// Local compatibility boundary only. Never expose the private binding publicly.
import {createHash} from 'node:crypto';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fail=(message,code='P0001',status=400)=>{throw Response.json({message,code},{status})};
const check=(ok,message='INVALID_INPUT')=>{if(!ok)fail(message)};
const object=x=>x && typeof x==='object'&&!Array.isArray(x);
const sharedKeys=new Set(['mindex.worshipBackgroundRegistry','mindex.theme',
 'mindex.ui.presenterThumbScale','mindex.music.fadeStop','mindex.bulletin.template.v1:youth-tov']);
// Match the existing PostgreSQL project-key exception only during validation.
const projectKey=/^((?:mindex\.atomic\.pending\.v2:\["|mindex\.atomic\.creation\.v1:|mindex\.department\.pending\.v1:\["|mindex\.bulletin\.(?:v1|template):))https:\/\/[a-z0-9]+\.supabase\.co(?=["/:])/;
export async function heads(api,kind){
 const rows=[];
 for(;;){
  const batch=await api.list(kind,rows.at(-1)??null,200);
  rows.push(...batch);
  if(batch.length<200)return rows;
 }
}
export async function bodies(api,kind,keys,serviceOnly=false,includeRevision=false){
 const rows=[];
 for(let i=0;i<keys.length;i+=64){
  const page=keys.slice(i,i+64);
  if(typeof api.readMany==='function')rows.push(...await api.readMany(kind,page,serviceOnly,includeRevision));
  else for(const h of page){
   const {body}=await api.read(kind,h.id,h.revision);
   rows.push(serviceOnly?body.service:body);
  }
 }
 return rows;
}
async function save(api,kind,id,expected,requestId,body,label='',device='preview',intent){
 check(Number.isSafeInteger(expected)&&expected>=0&&requestId);
 const r=await api.save({kind,id,expected,requestId,body,label,device,intent});
 if(r.error){
  const conflict=r.error==='REVISION_CONFLICT';
  if(kind==='praise')fail(conflict?'SINGLE_SONG_CONFLICT':'SINGLE_SONG_REQUEST_REUSED');
  if(kind==='settings')fail(conflict?'STATE_REVISION_CONFLICT':'STATE_REQUEST_REUSED');
  if(kind==='worship'||!conflict)fail(r.error);
  if(!expected)fail('duplicate key','23505',409);
  return null;
 }
 return r;
}
function patch(row,change){
 check(row&&object(change.patch));
 for(const [k,v] of Object.entries(change.patch)){
  check(!['id','service_id','section_id','__proto__','constructor','prototype'].includes(k));
  row[k]=object(v)&&['config','source_ref','asset','content_state'].includes(k)?{...row[k],...v}:v;
 }
 for(const [field,keys] of Object.entries(change.removeKeys||{})){
  check(Object.hasOwn(row,field)&&object(row[field]));
  for(const k of keys)delete row[field][k];
 }
}
function childDefaults(isSection,rows){
 const common={sort_order:0,title:'',template_id:null,template_modified:false,source_kind:'mindex',source_ref:{},config:{}};
 if(isSection)return {...common,section_key:'',...(rows.some(r=>Object.hasOwn(r,'person'))?{person:''}:{})};
 return {...common,element_type:'plain_text',person:'',body:'',song_id:null,song_version_id:null,
  scripture_id:null,scripture_reference:'',asset:{},input_mode:'',content_state:{},review_status:'draft',
  praise_record_id:null};
}
export async function worship(api,q,create,validate){
 const id=q.serviceId,n=create?0:Number(q.expectedRevision);
 check(create||Number.isSafeInteger(n)&&n>0,'REVISION_CONFLICT');
 const a=create?{service:{id,service_type_id:q.serviceTypeId,service_date:q.serviceDate},sections:[],elements:[],slides:[]}:
  (api.worshipBase?await api.worshipBase(id,n):await api.read('worship',id,n))?.body;
 check(a&&(create||api.worshipBase||await api.revision('worship',id)>=n),'REVISION_CONFLICT');
 for(const key of ['sections','elements']){
  const singular=key.slice(0,-1),suffix=key==='sections'?'Section':'Element';
  for(const c of q[singular+'Patches']||[])patch(a[key].find(r=>r.id===c.id),c);
  for(const c of (create?q[key]:q['new'+suffix+'s'])||[]){
   const row=key==='sections'?{id:c.id,service_id:id}:{id:c.id,section_id:c.sectionId};
   check(c.id&&!a[key].some(r=>r.id===c.id));
   if(validate)Object.assign(row,childDefaults(key==='sections',a[key]));
   patch(row,c);a[key].push(row);
  }
  a[key]=a[key].filter(r=>!q['delete'+suffix+'Ids']?.includes(r.id));
 }
 for(const m of q.elementMoves||[]){
  const row=a.elements.find(r=>r.id===m.id);check(row);row.section_id=m.sectionId;
 }
 check(a.elements.every(e=>a.sections.some(s=>s.id===e.section_id)));
 if(create&&validate)a.service={service_date_end:null,title:'',service_alias:'',status:'draft',worship_leader:'',praise_leader:'',template_id:null,template_modified:false,source_kind:'mindex',source_ref:{},notes:'',...a.service};
 patch(a.service,{patch:q.metadataPatch||{}});
 a.service.source_ref={...a.service.source_ref,mindexServiceDocument:q.document};
 if(validate)validate(a,q.document);
 a.revision=String(n+1);
 const r=await save(api,'worship',id,n,q.requestId,a,a.service.title||'','preview',q);
 return {aggregate:r.replayed?(await api.read('worship',id)).body:a,committedRevision:a.revision,replayed:r.replayed};
}
async function songDelta(api,known,polled){
 const ids=Object.keys(known).sort();
 if(!polled&&ids.length<=200&&typeof api.pollRevisions==='function')polled=await api.pollRevisions(null,ids);
 const missing=[],pending=[],revisions=[];
 for(const [i,id] of ids.entries()){
  const n=polled?polled.songs[i]:await api.revision('praise',id);
  if(n===null){missing.push(id);continue}
  revisions.push([id,n]);
  if(String(n)!==String(known[id]))pending.push({id,revision:n});
 }
 return {missing,changed:await bodies(api,'praise',pending),revisions};
}
const pick=(obj,keys)=>Object.fromEntries(keys.split(' ').filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]));
import {withEditVersion} from './direct.mjs';
import {adventPlan,calendarPlan,bulletinDefaults,getSearchCandidate} from './operations.mjs';
async function bulletinSource(api,p,direct){
 const aggregate=(await api.read('worship',p.service_id))?.body;
 if(!aggregate)return null;
 const {service,elements}=aggregate;
 const linked=async(source,ids,fields)=>{
  const keys=[...new Set(ids.filter(Boolean))].sort();
  if(!keys.length)return [];
  let rows=await api.catalog(source,keys);
  if(direct&&source==='mindex_scriptures')rows=(await direct.overlay(source,rows)).filter(r=>keys.includes(r.id));
  return rows.map(r=>pick(r,fields));
 };
 const scriptures=await linked('mindex_scriptures',elements.map(e=>e.scripture_id),'id reference');
 const legacy=await linked('mindex_songs',elements.filter(e=>!e.praise_record_id).map(e=>e.song_id),'id title hymn_no');
 const known=p.known||{},ids=elements.map(e=>e.praise_record_id).filter(Boolean);
 const delta=await songDelta(api,Object.fromEntries(ids.map(id=>[id,known.songRevisions?.[id]])));
 check(!delta.missing.length,'SONG_REFERENCE_MISSING');
 const month=service.service_date.slice(0,7);
 const valid=v=>/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(v)?v:month;
 const event=valid(p.events_month),months=[month,event,valid(p.roster_month)].sort();
 const start=months[0]+'-01',end=new Date(months[2]+'-01T00:00:00Z');
 end.setUTCMonth(end.getUTCMonth()+1,7);
 const until=end.toISOString().slice(0,10);
 const range=new URLSearchParams({order:'date.asc,id.asc'});
 range.append('date','gte.'+start);range.append('date','lte.'+until);
 const calendar=await table(api,'mindex_sunday_calendar','GET',range,null,direct);
 const services=[],history=[],annual=[];
 const prior=new Map((await bodies(api,'bulletin',await heads(api,'bulletin'))).map(r=>[r.service_id,r.content]));
 for(const w of await bodies(api,'worship',await heads(api,'worship'),true)){
  annual.push(w);
  if(w.service_date>=start&&w.service_date<=until)services.push({...pick(w,'id service_type_id service_date title service_alias'),source_ref:pick(w.source_ref||{},'no_gathering no_gathering_reason friday_template')});
  if(w.service_type_id!==service.service_type_id||w.id===service.id)continue;
  const content=prior.get(w.id);
  if(content)history.push({id:w.id,date:w.service_date,content:{...pick(content,'reuse eventsMonth'),fields:pick(content.fields||{},'brand church notices staff motto verse website address meeting welcome issue eventsText monthlyTheme')}});
 }
 services.sort((a,b)=>a.service_date.localeCompare(b.service_date)||a.id.localeCompare(b.id));
 const monthly=(await api.read('schedule',event))?.body??null;
 const groups={aggregate:{...aggregate,bulletinDefaults:bulletinDefaults(service,annual,history,await api.operationsPolicy?.(),event)},songs:{revisions:delta.revisions,native:delta.changed,legacy},scriptures,calendar,services,history,monthly};
 const tokens={},changed={};
 for(const [key,value] of Object.entries(groups)){
  tokens[key]=hash(key==='songs'?[delta.revisions,legacy]:value);
  if(tokens[key]!==known[key])changed[key]=value;
 }
 return {tokens,changed};
}
function validSongId(id){
 if(typeof id!=='string')return false;
 if(/^(?:knh|kth|ccm|kid)-\d{3,}(?:-\d{3})?$/.test(id))return true;
 const m=/^SONG-(?:HYMN-([NT])(\d{3})|(?:CONT|CHLD)-(\d{4}))-(\d{4})$/.exec(id);
 return !!m&&+m[4]>0&&(m[1]?+m[2]>0&&+m[2]<=(m[1]==='N'?645:558):+m[3]>0);
}
async function department(api,{calendar_id,field_name}){
 const kind=new Map([['children_prayer','children'],['youth_prayer','youth'],['youth_offering_prayer','youth'],['young_adult_prayer','young-adult']]).get(field_name);
 check(kind,'INVALID_DEPARTMENT_FIELD');
 const calendar=(await api.read('calendar',calendar_id))?.body;
 check(calendar,'DEPARTMENT_CALENDAR_MISSING');
 const matches=(await heads(api,'worship')).filter(h=>!h.sort_key||h.sort_key===calendar.date);
 const services=(await bodies(api,'worship',matches)).filter(({service:s})=>
  s.service_date===calendar.date&&s.service_type_id.replaceAll('_','-')===kind);
 services.sort((a,b)=>a.service.id<b.service.id?-1:1);
 return {calendar,services};
}
const searchKey=t=>t.normalize('NFKC').toLowerCase().replace(/[^a-z0-9가-힣ᄀ-ᄒㄱ-ㆎ一-鿿]/gu,'');
async function videos(api,query){
 const term=searchKey(Array.from(query||'').slice(0,256).join(''));
 if(!term)return [];
 const candidates=[];
 const all=await heads(api,'worship');
 for(let i=0;i<all.length;i+=32){
  for(const {sections,elements,service} of await bodies(api,'worship',all.slice(i,i+32))){
   const offering=new Set(sections.filter(s=>s.section_key==='offering').map(s=>s.id));
   for(const e of elements){
    if(e.element_type!=='video'||!offering.has(e.section_id))continue;
    const label=String(e.source_ref?.label||'').replace(/\s/g,'');
    if(label==='참고화면'||(!['offering.video','offering.media'].includes(e.source_ref?.slotKey)&&
      !['봉헌영상','어린이부봉헌영상','봉헌찬양','봉헌찬송','봉헌특송'].includes(label)))continue;
    if(['templateSuppressed','template_suppressed','hiddenInPresentation','hidden_in_presentation'].some(k=>e.config?.[k]===true)
      ||[e.content_state?.state,e.content_state?.status].includes('suppressed'))continue;
    const asset=e.asset?.url?e.asset:e.config?.asset;
    const url=String(asset?.url||asset?.path||asset?.href||'').trim();
    if(/^(javascript|data):/i.test(url)||!(/^(https?:\/\/|\/|[.]{1,2}\/)/i.test(url)||/[.](mp4|webm|mov|m4v|png|jpe?g|gif|webp|svg|pdf|mp3|m4a|wav|aac|ogg|flac)([?#].*)?$/i.test(url)))continue;
    const name=String(asset?.name||asset?.title||'').trim();
    const media=url.replace(/^https:\/\/tdulobbnppmpiqqxbvqy\.supabase\.co(?=\/storage\/v1\/object\/public\/mindex-worship-media\/)/,
      'https://mindex-gateway.mindex-b69.workers.dev');
    const known=media==='https://mindex-gateway.mindex-b69.workers.dev/storage/v1/object/public/mindex-worship-media/services/222e03ec-096e-4530-af33-d952eb23f9b7/35e6f2a3-ec9a-456d-9a28-d648e3f91a03/1792893957703-.mp4';
    const title=String(e.config?.introSlide?.title||(known?'문들아 머리 들어라':'')||name.replace(/[.][a-z0-9]+$/i,'')||e.title||'').trim();
    if(title&&searchKey(title+' '+name+(known?' 히즈쇼 HisShow':'')).includes(term))
     candidates.push({id:e.id,title,asset_name:name||title,asset_url:media,service_date:service.service_date});
   }
  }
 }
 candidates.sort((a,b)=>(b.service_date||'').localeCompare(a.service_date||'')||a.id.localeCompare(b.id));
 const unique=new Map();
 for(const {id,...row} of candidates){
  const key=JSON.stringify([row.asset_url,searchKey(row.title)]);
  if(!unique.has(key))unique.set(key,row);
  if(unique.size===12)break;
 }
 return [...unique.values()];
}
const stamp=rows=>rows.map(r=>[r.id,r.revision]).sort(([a],[b])=>a<b?-1:a>b?1:0);
async function transaction(api,scope,id,q,plan,prior=undefined){
 const digest=hash(q);
 async function replay(prior){
  check(prior.request_hash===digest,'REQUEST_ID_REUSED');
  if(scope==='songs'&&q.operation==='create')check(await api.revision('praise',prior.body.id),'SINGLE_SONG_CREATED_THEN_REMOVED');
  return Object.hasOwn(prior.body,'replayed')?{...prior.body,replayed:true}:prior.body;
 }
 const old=prior===undefined?await api.receipt(scope,id):prior;
 if(old)return replay(old);
 const {changes,result,guards}=await plan();
 try{await api.atomic(scope,id,digest,changes,result,guards||[],scope==='calendar'||scope==='songs'||scope.startsWith('delete:')?q:null)}
 catch(error){
  const concurrent=await api.receipt(scope,id);
  if(concurrent)return replay(concurrent);
  if(/constraint|malformed JSON/i.test(error.message))fail('REVISION_CONFLICT');
  fail('TEMPORARY_SAVE_FAILURE','50300',503);
 }
 return result;
}
async function prepare(api,p,snapshot){
 check(/^[a-f0-9]{64}$/.test(p.p_token)&&/^mindex\.atomic\.pending\.v[12]:/.test(p.p_pending_key),'INVALID_WORSHIP_PREPARE');
 const label=hash(['device',p.p_token]),owner=createHash('sha256').update(p.p_token).digest('hex');
 const keys={pending:p.p_pending_key,history:'mindex.worshipRecoverySnapshots.v1',latest:p.p_latest_key};
 const names=['pending'];
 if(snapshot){
  const sid=JSON.parse(p.p_latest_value)?.serviceId;
  check(sid&&keys.latest==='mindex.worshipRecoverySnapshot.latest.v1.'+sid&&JSON.parse(p.p_pending_value)?.request?.serviceId===sid,'INVALID_WORSHIP_SNAPSHOT');
  names.push('latest');
 }
 if(!snapshot||p.p_history_value!=null||p.p_history_id!=null)names.push('history');
 check(new Set(names.map(k=>p['p_'+k+'_id'])).size===names.length,'INVALID_WORSHIP_PREPARE');
 const status=await api.prepareStateStatus?.(label,p.p_pending_id,names.map(name=>hash([label,keys[name]])));
 return transaction(api,label,p.p_pending_id,p,async()=>{
  const changes=[],result={};
  for(const name of names){
   const key=keys[name],id=hash([label,key]),value=p['p_'+name+'_value'],requestId=p['p_'+name+'_id'],n=p['p_'+name+'_revision'];
   check(typeof requestId==='string'&&/^(0|[1-9]\d*)$/.test(n)&&(typeof value==='string'||(!snapshot&&name==='pending'&&value===null)),'INVALID_WORSHIP_PREPARE');
   const body={key,value,revision:String(Number(n)+1),requestId};
   changes.push({kind:'settings',id,expected:Number(n),requestId,label,body});
   result[name==='pending'?'prepare':name]=snapshot&&p.p_history_revision==='receipt-v1'?
    {key,requestId,revision:body.revision,sha256:createHash('sha256').update(value).digest('hex')}:body;
  }
  if(status){
   const missing=changes.filter(row=>!status.present.has(row.id));
   if(missing.length)await api.seedDeviceStates(owner,label,missing);
  }else{
   for(const {id,body} of changes)if(!await api.revision('settings',id))await api.seedState(owner,'device',body.key,label,id);
  }
  return {changes,result};
 },status?.receipt);
}
async function removeService(api,q){
 check(q.confirmDelete===true&&q.protocolVersion===1,'DELETE_INTENT_REQUIRED');
 const id=q.serviceId,expected=Number(q.expectedRevision);
 return transaction(api,'delete:'+id,q.requestId,q,async()=>{
  check(await api.revision('worship',id)===expected&&expected>0,'REVISION_CONFLICT');
  const changes=[{kind:'worship',id,expected,body:null}];
  const bulletin=await api.revision('bulletin',id);
  if(bulletin)changes.push({kind:'bulletin',id,expected:bulletin,body:null});
  return {changes,result:{aggregate:null,deleted:true,replayed:false,committedRevision:String(expected+1),currentRevision:String(expected+1)}};
 });
}
async function calendarWrite(api,q){
 check(typeof q.expected==='string'&&typeof q.value==='string'&&q.value.length<=200&&!/[\r\n]/.test(q.value)&&Array.isArray(q.requests),'INVALID_CALENDAR_LINK_REQUEST');
 return transaction(api,'calendar',q.requestId,q,async()=>{
  const before=await heads(api,'worship');
  const expected=await api.revision('calendar',q.calendarId);
  const {calendar,services}=await department(api,{calendar_id:q.calendarId,field_name:q.field});
  check((calendar[q.field]||'')===q.expected,'CALENDAR_REVISION_CONFLICT');
  check(JSON.stringify(q.requests.map(r=>r.serviceId).sort())===JSON.stringify(services.map(s=>s.service.id)),'DEPARTMENT_SERVICE_SET_CHANGED');
  calendar[q.field]=q.value;
  const changes=[{kind:'calendar',id:q.calendarId,expected,body:calendar,label:'mindex_sunday_calendar',sortKey:calendar.date}];
  const matches=e=>(['children_prayer','youth_offering_prayer'].includes(q.field)?['봉헌기도']:['대표기도','기도']).includes(e?.source_ref?.label);
  for(const a of services){
   const r=q.requests.find(v=>v.serviceId===a.service.id);
   check(Number(r.expectedRevision)===Number(a.revision),'REVISION_CONFLICT');
   check(!Object.keys(r.metadataPatch||{}).length&&['sectionPatches','deleteSectionIds','deleteElementIds','elementMoves'].every(k=>!r[k]?.length),'INVALID_ASSIGNEE_PATCH');
   for(const patch of r.elementPatches||[]){
    const row=a.elements.find(e=>e.id===patch.id);
    check(matches(row)&&Object.keys(patch.patch).join()==='person'&&!Object.keys(patch.removeKeys||{}).length&&patch.patch.person===q.value,'INVALID_ASSIGNEE_PATCH');
    row.person=q.value;
   }
   for(const s of r.newSections||[]){
    check(!a.sections.some(e=>e.id===s.id)&&r.newElements?.some(e=>e.sectionId===s.id),'INVALID_ASSIGNEE_PATCH');
    const row={...childDefaults(true,a.sections),id:s.id,service_id:r.serviceId};patch(row,s);a.sections.push(row);
   }
   for(const e of r.newElements||[]){
    check(matches(e.patch)&&e.patch.person===q.value&&!a.elements.some(row=>row.id===e.id)&&a.sections.some(s=>s.id===e.sectionId),'INVALID_ASSIGNEE_PATCH');
    const row={...childDefaults(false,a.elements),id:e.id,section_id:e.sectionId};patch(row,e);a.elements.push(row);
   }
   check(a.elements.some(matches)&&a.elements.filter(matches).every(e=>e.person===q.value),'ASSIGNEE_POSTCONDITION_FAILED');
   const n=Number(a.revision);a.revision=String(n+1);
   if(r.document)a.service.source_ref={...a.service.source_ref,mindexServiceDocument:r.document};
   changes.push({kind:'worship',expected:n,id:r.serviceId,body:a,label:a.service.title||'',sortKey:calendar.date,requestId:r.requestId});
  }
  return {changes,result:{calendar,services,replayed:false},guards:[['worship',stamp(before)]]};
 });
}
async function songs(api,q){
 check(q.protocolVersion===1&&['create','same_song','related','delete'].includes(q.operation),'INVALID_SINGLE_SONG_REQUEST');
 return transaction(api,'songs',q.requestId,q,async()=>{
  const op=q.operation,create=op==='create',remove=op==='delete',base=create?q.baseId:q.id;
  const index=await api.praiseIndex(),guards=[['praise',stamp(index)]];
  const records=[],changes=[],deleted=[];
  let id=base,affected=[],members=[];
  const rows=new Map();
  const load=async key=>{
   if(!rows.has(key)){
    const r=(await api.read('praise',key))?.body;
    check(r,'SINGLE_SONG_MISSING');rows.set(key,r);
   }
   return rows.get(key);
  };
  if(base)await load(base);
  if(create){
   const {metadata,content}=q;
   check(object(metadata)&&object(content)&&typeof metadata.title==='string'&&metadata.title.trim()&&
    !['id','versions','related_song_ids','same_song_ids'].some(k=>k in metadata)&&!['id','source_song_id','canonical_song_id'].some(k=>k in content),'INVALID_SINGLE_SONG_CREATE');
   const prefix=base?base.slice(0,14):q.prefix==='ccm'?'SONG-CONT':q.prefix==='kid'?'SONG-CHLD':q.prefix;
   check(base?/^SONG-(CONT|CHLD)-\d{4}$|^SONG-HYMN-[NT]\d{3}$/.test(prefix):['SONG-CONT','SONG-CHLD'].includes(prefix),'INVALID_SINGLE_SONG_PREFIX');
   const next=await api.nextPraise(prefix);
   check(next<=9999,'SINGLE_SONG_SUFFIX_EXHAUSTED');
   id=prefix+'-'+String(next).padStart(4,'0')+(base?'':'-0001');
   if(base)affected=[base,...(rows.get(base).relations?.same_song||[])];
   members=[...affected,id].sort();
   rows.set(id,{id,revision:0,metadata,content,relations:{same_song:[],related:[]}});
  }else if(op==='related'||op==='same_song'){
   check(Array.isArray(q.members)&&q.members.includes(id)===(op==='same_song'),'INVALID_SINGLE_SONG_MEMBERS');
   members=[...new Set(q.members)].sort();
   for(const key of members)await load(key);
   affected=op==='related'?[id]:[...members];
   if(op==='same_song')for(const key of affected){
    for(const other of (await load(key)).relations?.same_song||[])if(!affected.includes(other))affected.push(other);
   }
  }else{
   const r=rows.get(id);
   const nonempty=(v,skip)=>Object.entries(v).some(([k,x])=>!skip.includes(k)&&!['null','""','[]','{}','false'].includes(JSON.stringify(x)));
   check(!id.startsWith('SONG-HYMN-')&&!r.content.forms?.length&&r.content.audio_set==null&&!r.relations?.related?.length&&
    !nonempty(r.content,['name','raw_section_name','is_primary','praise_types','forms','audio_set','source_count','_worshipVersionPersisted'])&&
    !nonempty(r.metadata,['title','praise_types','_relationalVersionsLoaded','_memoHasVersions']),'SINGLE_SONG_NOT_EMPTY');
   affected=[id];
   for(const row of await bodies(api,'praise',index)){
    check(!row.relations?.related?.includes(id),'SINGLE_SONG_NOT_EMPTY');
    if(row.id!==id&&row.relations?.same_song?.includes(id))affected.push(row.id);
   }
   const worshipRows=await heads(api,'worship');
   guards.push(['worship',stamp(worshipRows)]);
   const ids=[id,r.legacy?.versionId,r.legacy?.songId].filter(Boolean);
   for(const row of await bodies(api,'worship',worshipRows)){
    const source=JSON.stringify(row);
    check(!ids.some(key=>source.includes(key)),'SINGLE_SONG_IN_USE');
   }
   check(await api.canRetirePraise(id),'SINGLE_SONG_HISTORY_REVIEW_REQUIRED');
  }
  if(!create||base){
   check(object(q.expectedRevisions)&&JSON.stringify(Object.keys(q.expectedRevisions).sort())===JSON.stringify(affected.sort()),'INVALID_SINGLE_SONG_REVISIONS');
   for(const key of affected)check((await load(key)).revision===Number(q.expectedRevisions[key]),'SINGLE_SONG_CONFLICT');
  }
  if(create)affected.push(id);
  for(const key of affected.sort()){
   const row=rows.get(key),expected=row.revision;
   if(remove&&key===id){
    changes.push({kind:'praise',id,expected,body:null});deleted.push(id);continue;
   }
   row.relations||={same_song:[],related:[]};
   if(op==='related')row.relations.related=members;
   else row.relations.same_song=(members.includes(key)?members:(row.relations.same_song||[]).filter(x=>remove?x!==id:!members.includes(x))).filter(x=>x!==key).sort();
   row.revision++;
   records.push(row);changes.push({kind:'praise',id:key,expected,body:row,label:row.metadata.title||''});
  }
  return {changes,guards,result:{...(create?{id}:{}),records,deleted}};
 });
}
// Keep the common write path out of the large, lazily compiled RPC dispatcher.
function rpc(api,name,p,validate,direct){
 if(name==='create_worship_service_v1'||name==='save_worship_service_v1')
  return worship(api,p.req,name==='create_worship_service_v1',validate);
 return otherRpc(api,name,p,direct);
}
async function otherRpc(api,name,p,direct){
 const editor=async include=>{
  const result=await api.bulletinEditor(p.service_id,include);
  if(!direct?.clock)return result;
  return {...result,dependencies:hash([result.dependencies,await direct.clock(),await api.operationsPolicy?.()])};
 };
 switch(name){
 case 'get_home_overview_v1':{
  const rows=await table(api,'mindex_bible_translations','GET',new URLSearchParams({is_active:'eq.true'}));
  const editions=rows.filter(row=>row.metadata?.canonical_source).map(row=>({...pick(row,'id name language'),canonical_source:row.metadata.canonical_source}));
  const summary=await api.operationsSummary?.();
  return {editions,songs:summary?.songs??null};
 }
 case 'get_recent_edits_v1':{
  const summary=await api.operationsSummary?.();
  if(summary?.recent)return summary.recent;
  const read=async(name,select)=>table(api,name,'GET',new URLSearchParams({select,order:'updated_at.desc',limit:'12'}));
  const [services,bulletins]=await Promise.all([read('mindex_worship_services','id,updated_at'),read('mindex_bulletins','service_id,updated_at')]);
  return [...services.map(r=>pick(r,'id updated_at')),...bulletins].sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at));
 }
 case 'get_calendar_plan_v1':{
  const policy=await api.operationsPolicy?.();
  const plan=calendarPlan(p.years,policy);
  return {...plan,advent:adventPlan(p.years,policy)};
 }
 case 'search_bible_verses':{
  const {p_query:term,p_translation_id:translation,p_page:page=0,p_page_size:size=50}=p;
  check(typeof term==='string'&&term.trim()&&Number.isSafeInteger(page)&&page>=0&&Number.isInteger(size)&&size>=1&&size<=1000);
  const params=new URLSearchParams({translation_id:'eq.'+translation,is_active:'eq.true',limit:String(size),
   text:'ilike.%'+term.replace(/[\\%_]/g,c=>'\\'+c)+'%'});
  async function get(n){
   params.set('offset',String(n*size));
   return table(api,'mindex_bible_verses','GET',params);
  }
  let rows=await get(page);
  const total=Number(rows.range.split('/')[1]);
  const resolved=Math.min(page,Math.max(0,Math.ceil(total/size)-1));
  if(total&&resolved!==page)rows=await get(resolved);
  return rows.map(r=>({...pick(r,'id book_code chapter verse verse_end text section_title metadata'),total_count:total,resolved_page:resolved}));
 }
 case 'delete_worship_service_v1':return removeService(api,p.req);
 case 'save_calendar_assignee_v1':{
  const result=await calendarWrite(api,p.req);
  if(!direct)return result;
  const [calendar]=await direct.overlay('mindex_sunday_calendar',[result.calendar],p.req.calendarId);
  return {...result,calendar:withEditVersion('mindex_sunday_calendar',calendar)};
 }
 case 'mutate_single_praise_v1':return songs(api,p.req);
 case 'mindex_worship_prepare_v1':case 'mindex_worship_snapshot_prepare_v1':return prepare(api,p,name.includes('snapshot'));
 case 'mindex_state_read_page_v1':{
  const rows=await rpc(api,'mindex_state_read_v1',p);
  return {version:hash(rows),total:rows.length,rows:rows.filter(r=>!p.p_after||r.key>p.p_after).slice(0,32)};
 }
 case 'search_offering_videos_v1':return videos(api,p.p_query);
 case 'get_department_assignee_context_v1':{
  const result=await department(api,p);
  if(direct)result.calendar=(await direct.overlay('mindex_sunday_calendar',[result.calendar],p.calendar_id))[0];
  return result;
 }
 case 'get_bulletin_editor_v1':return editor(true);
 case 'get_bulletin_source_delta_v1':{
  if(!p.track_dependencies)return bulletinSource(api,p,direct);
  const {dependencies}=await editor(false);
  // Periodic refresh shares the editor cache scoped by service and both months.
  if(p.known_dependencies===dependencies && object(p.known)){
   const tokens=pick(p.known,'aggregate songs scriptures calendar services history monthly');
   if(Object.keys(tokens).length===7&&Object.values(tokens).every(t=>typeof t==='string'&&/^[0-9a-f]{64}$/.test(t)))
    return {tokens,changed:{},dependencies};
  }
  const source=await bulletinSource(api,p,direct);
  return source&&{...source,dependencies};
 }
 case 'get_live_praise_delta_v1':{
  const {changed,missing}=await songDelta(api,p.known);
  return {changed,missing};
 }
 case 'get_presenter_live_changes_v1':{
  const ids=Object.keys(p.known_praise||{}).sort();
  if(ids.length&&ids.length<=200&&typeof api.pollRevisions==='function'){
   const polled=await api.pollRevisions(p.sid,ids);
   if(!polled.service||String(polled.service)!==p.known_revision)return {worshipChanged:true};
   const {changed,missing}=await songDelta(api,p.known_praise,polled);
   return {worshipChanged:false,praise:{changed,missing}};
  }
  const rev=await api.revision('worship',p.sid);
  if(!rev||String(rev)!==p.known_revision)return {worshipChanged:true};
  return {worshipChanged:false,praise:await rpc(api,'get_live_praise_delta_v1',{known:p.known_praise})};
 }
 case 'get_worship_service_v1':case 'get_worship_service_if_changed_v1':{
  if(name==='get_worship_service_if_changed_v1'&&typeof api.revision==='function'){
   const rev=await api.revision('worship',p.sid);
   if(rev===null)return {status:'missing'};
   if(String(rev)===String(p.known_revision))return {status:'unchanged'};
   const [aggregate]=await bodies(api,'worship',[{id:p.sid,revision:rev}]);
   return {status:'changed',aggregate};
  }
  const a=(await api.read('worship',p.sid))?.body??null;
  if(name==='get_worship_service_v1')return a;
  return !a?{status:'missing'}:a.revision===String(p.known_revision)?{status:'unchanged'}:{status:'changed',aggregate:a};
 }
 case 'mindex_handoff_read_v1':{
  check(p.p_scope==='device'&&object(p.p_revisions)&&Array.isArray(p.p_targets)&&p.p_targets.every(t=>/^[a-f0-9]{64}$/.test(t)),'INVALID_HANDOFF_FILTER');
  const rows=(await rpc(api,'mindex_state_read_v1',p)).filter(r=>r.key.startsWith('mindex.handoff.draft.v1:'));
  check(Object.keys(p.p_revisions).every(k=>rows.some(r=>r.key===k)),'STALE_STATE_RESPONSE');
  return rows.filter(r=>(Object.hasOwn(p.p_revisions,r.key)||p.p_targets.includes(r.key.slice(-64)))&&p.p_revisions[r.key]!==r.revision);
 }
 case 'mindex_state_read_delta_v1':{
  check(p.p_scope==='device','INVALID_STATE_SCOPE');
  check(object(p.p_revisions),'INVALID_STATE_REVISIONS');
  const rows=await rpc(api,'mindex_state_read_v1',p),keys=new Set(rows.map(row=>row.key));
  check(Object.keys(p.p_revisions).every(k=>keys.has(k)),'STALE_STATE_RESPONSE');
  return rows.filter(row=>String(p.p_revisions[row.key])!==String(row.revision));
 }
 case 'mindex_state_read_v1':case 'mindex_state_write_v1':{
  check(p.p_scope==='shared'||(typeof p.p_token==='string'&&typeof p.p_scope==='string'&&/^(device|session:[a-f0-9-]{36})$/.test(p.p_scope)&&/^[a-f0-9]{64}$/.test(p.p_token)),'INVALID_STATE_SCOPE');
  const owner=p.p_scope==='shared'?'shared':createHash('sha256').update(p.p_token).digest('hex');
  const device=hash([p.p_scope,p.p_scope==='shared'?null:p.p_token]);
  if(name==='mindex_state_read_v1'){
   const rows=[];
   if(typeof api.deviceHeads==='function'){
    let cursor='';
    for(;;){
     const keys=await api.deviceHeads(device,cursor);
     rows.push(...await bodies(api,'settings',keys));
     if(keys.length<32)break;
     cursor=keys.at(-1).id;
    }
   }else{
    const keys=(await heads(api,'settings')).filter(h=>h.label===device);
    rows.push(...await bodies(api,'settings',keys));
   }
   const merged=new Map();
   if(typeof api.importedState==='function'){
    let after='';
    for(;;){
     const page=await api.importedState(owner,p.p_scope,after);
     for(const row of page)merged.set(row.key,row);
     if(page.length<32)break;
     after=page.at(-1).key;
    }
   }
   for(const row of rows)merged.set(row.key,row);
   return [...merged.values()].sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  }
  check(typeof p.p_key==='string'&&/^mindex[.:]/.test(p.p_key)&&p.p_key.length<=512&&!/(supabase|auth|credential|deviceReporter)/i.test(p.p_key.replace(projectKey,'$1PROJECT'))&&!['mindex.url','mindex.key'].includes(p.p_key)&&/^(0|[1-9][0-9]*)$/.test(p.p_revision)&&(typeof p.p_value==='string'||p.p_value===null),'INVALID_STATE_VALUE');
  check(p.p_scope!=='shared'||sharedKeys.has(p.p_key),'PRIVATE_STATE_REQUIRED');
  const n=Number(p.p_revision),body={key:p.p_key,value:p.p_value,revision:String(n+1),requestId:p.p_request_id};
  const id=hash([device,p.p_key]);
  if(typeof api.seedState==='function' && !await api.revision('settings',id))await api.seedState(owner,p.p_scope,p.p_key,device,id);
  await save(api,'settings',id,n,p.p_request_id,body,device,device);
  return body;
 }
 case 'get_single_praise_records_v1':
  if(typeof api.latestPraise==='function')return api.latestPraise(p.ids);
  return (await Promise.all([...new Set(p.ids)].sort().map(async id=>(await api.read('praise',id))?.body))).filter(Boolean);
 case 'save_single_praise_record_v1':{
  const {record,expectedRevision:n,requestId}=p.req;
  check(validSongId(record?.id)&&record.revision===n&&object(record.metadata)&&object(record.content),'INVALID_SINGLE_SONG_REQUEST');
  const body={...record,revision:n+1};
  await save(api,'praise',record.id,n,requestId,body);
  return body;
 }
 case 'get_praise_catalog_search_v1':case 'get_praise_catalog_columns_v1':
 case 'get_praise_catalog_brief_v1':case 'get_praise_catalog_records_v1':{
  check(p.expected_epoch==='local'&&Array.isArray(p.ids)&&p.ids.length<=200&&new Set(p.ids).size===p.ids.length,'PRAISE_STORAGE_CHANGED');
  const index=new Map((await api.praiseIndex()).map(row=>[row.id,row]));
  check(p.ids.every(id=>index.has(id)),'PRAISE_STORAGE_CHANGED');
  const rows=await bodies(api,'praise',p.ids.map(id=>index.get(id)));
  if(name==='get_praise_catalog_records_v1')return rows;
  const search=rows.map(r=>({...r,searchOnly:true,content:{...r.content,forms:r.content.forms||[]}}));
  if(name==='get_praise_catalog_columns_v1')return {rows:search};
  if(name==='get_praise_catalog_search_v1')return search;
  return search.map(r=>{
   const m=r.metadata,c=r.content;
   return [r.id,r.revision,[m.title,m.subtitle,m.original_title,m.hymn_no,m.scripture,m.praise_types,m.metadata,m.related_song_ids],
    r.legacy,r.relations,r.previousIds||[],[c.name,c.curated_version_name,c.version_label,c.raw_section_name,c.output_title,c.hymn_no,c.praise_types,c.metadata],
    c.audio_set,c.forms.map(f=>[f.id,f.part_type,f.part_number,f.part_variant,f.label,f.lyrics,f.review_status]),...(p.title_index===1?[getSearchCandidate(m.title)]:[])];
  });
 }
 case 'get_praise_catalog_boot_v1':case 'get_praise_catalog_index_v1':
 case 'get_praise_storage_status_v1':case 'get_single_praise_catalog_page_v1':{
  if(name==='get_praise_storage_status_v1'&&typeof api.praiseStatus==='function')return api.praiseStatus();
  const all=typeof api.praiseIndex==='function'?await api.praiseIndex():(await heads(api,'praise')).map(({id,revision})=>({id,revision})).sort((a,b)=>a.id<b.id?-1:1),epoch='local',manifest=hash(all);
  const status={protocol:1,phase:all.length?'native':'legacy',recordCount:all.length,epoch,manifest,catalogIndex:1};
  if(name==='get_praise_storage_status_v1')return status;
  const index={epoch,manifest,entries:stamp(all),brief:1,searchColumns:1};
  if(name==='get_praise_catalog_boot_v1')return {status,index};
  check(epoch===p.expected_epoch&&manifest===p.expected_manifest,'PRAISE_STORAGE_CHANGED');
  if(name==='get_praise_catalog_index_v1')return index;
  const keys=all.filter(r=>r.id>(p.after_id||'')).slice(0,Math.min(200,p.page_size));
  return {epoch,manifest,after:keys.at(-1)?.id??null,records:await bodies(api,'praise',keys)};
 }
 default:fail('Unavailable local RPC '+name,'PGRST202',404);
 }
}
const tables=new Map([
 ['mindex_bulletins',['bulletin','service_id']],
 ['mindex_bulletin_templates',['template','template_key']],
 ['mindex_bulletin_monthly_schedules',['schedule','month']]
]);
const historyFields='service_id,content,mindex_worship_services!inner(service_date,service_type_id)';
const books='GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV 1MA 2MA BAR DA1 GKE JDT SIR TOB WSD'.split(' ');
function paginate(rows,params){
 const start=Number(params.get('offset')||0),limit=Number(params.get('limit')||1000);
 check([start,limit].every(x=>Number.isSafeInteger(x)&&x>=0));
 for(const entry of (params.get('order')||'id.asc').split(',').reverse()){
  const [key,desc]=entry.split('.');
  rows.sort((a,b)=>(typeof a[key]==='number'?a[key]-b[key]:String(a[key]).localeCompare(String(b[key])))*(desc==='desc'?-1:1));
 }
 return rows.slice(start,start+limit);
}
function project(row,field){
 const [alias,path]=field.split(':');
 if(!path)return [alias,row[alias]];
 check(/^(?:raw_payload|config|source_ref|metadata)(?:->>?\w+)+$/.test(path));
 return [alias,path.split(/->>?/).reduce((v,k)=>v?.[k],row)??null];
}
function inFilter(params,key){
 const values=params.get(key)?.match(/^in[.][(]([a-zA-Z0-9_:,-]+)[)]$/)?.[1].split(',');
 check(values?.length&&values.length<=1000&&values.every(Boolean),'UNSUPPORTED_FILTER');
 return new Set(values);
}
async function archive(api,name,method,params,p,direct){
 const source=name==='mindex_worship_import_sources';
 const id=params.get('id')?.match(/^eq[.](.+)$/)?.[1];
 check([...params.keys()].every(k=>['select','id','order','offset','limit',...(source?['service_date','updated_at']:['candidate_level','import_source_id'])].includes(k)));
 const subset=source&&method==='GET'&&params.has('id')&&!id?inFilter(params,'id'):null;
 check(!params.has('id')||id||subset);
 if(method==='PATCH'){
  check(source&&id&&params.get('updated_at')?.startsWith('eq.')&&Object.keys(p).join()==='raw_payload');
  const old=await api.read('archive',id);
  check(old,'ARCHIVE_MISSING');
  if(old.body.updated_at!==params.get('updated_at').slice(3))return [];
  const leader=p.raw_payload?.service?.leader;
  check(typeof leader==='string'&&leader.length<=200&&!/[\r\n]/.test(leader),'INVALID_LEADER');
  const row=old.body;
  row.raw_payload={...row.raw_payload,service:{...row.raw_payload?.service,leader}};
  row.updated_at=new Date().toISOString();
  return await save(api,'archive',id,old.revision,crypto.randomUUID(),row)?[row]:[];
 }
 check(method==='GET');
 if(source){
  check(!params.has('service_date')||params.get('service_date')==='not.is.null');
  const rows=id?[(await api.read('archive',id))?.body].filter(Boolean):await bodies(api,'archive',(await heads(api,'archive')).filter(h=>!subset||subset.has(h.id)));
  const merged=direct?await direct.overlay(name,rows,id):rows;
  return paginate(merged.filter(r=>(!subset||subset.has(r.id))&&(!params.has('service_date')||r.service_date!=null)),params);
 }
 check(params.get('candidate_level')==='eq.element');
 const ids=params.has('import_source_id')?[...inFilter(params,'import_source_id')]:(await heads(api,'archive')).map(h=>h.id);
 const rows=[];
 for(let n=0;n<ids.length;n+=100)rows.push(...await api.candidates(ids.slice(n,n+100)));
 return paginate(rows.filter(r=>r.candidate_level==='element'&&(!id||r.id===id)),params);
}
// The usual app order only contains ISO dates and lower-case type IDs.
// Avoid initializing ICU on this path. Underscore sorts before hyphen in
// the default collation. For any other alphabet keep the full locale sort.
function sortWorshipOverview(rows){
 const types=new Map();
 for(const {service_date:day,service_type_id:type} of rows){
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||
     typeof type!=='string'||!/^[a-z0-9_-]+$/.test(type))return false;
  if(!types.has(type))types.set(type,type.replaceAll('_','!'));
 }
 rows.sort((a,b)=>{
  const x=a.service_date,y=b.service_date;
  if(x!==y)return x<y?-1:1;
  const left=types.get(a.service_type_id),right=types.get(b.service_type_id);
  return left===right?0:left<right?-1:1;
 });
 return true;
}
async function table(api,name,method,params,p,direct,fixture=false){
 if(method==='GET'&&name==='mindex_worship_presenter_slides'){
  check([...params.keys()].every(k=>['select','order','offset','limit','service_id'].includes(k)),'UNSUPPORTED_FILTER');
  const filter=params.get('service_id');
  const ids=filter?.match(/^eq[.]([a-zA-Z0-9_-]+)$/)?.slice(1) ??
   filter?.match(/^in[.][(]([a-zA-Z0-9_,-]+)[)]$/)?.[1].split(',');
  check(filter===null||ids?.length&&ids.length<=100&&ids.every(Boolean),'UNSUPPORTED_FILTER');
  const rows=[];
  function append(a){
   if(!a)return;
   const svc=a.service,sections=new Map(a.sections.map(x=>[x.id,x])),elements=new Map(a.elements.map(x=>[x.id,x]));
   for(const sl of a.slides||[]){
    const el=elements.get(sl.element_id),sec=sections.get(el?.section_id);
    if(!sec||sec.service_id!==svc.id)continue;
    rows.push({service_id:svc.id,service_type_id:svc.service_type_id,service_date:svc.service_date,
     section_id:sec.id,section_order:sec.sort_order,section_key:sec.section_key,section_title:sec.title,
     element_id:el.id,element_order:el.sort_order,element_type:el.element_type,element_title:el.title,
     element_person:el.person,song_id:el.song_id,song_version_id:el.song_version_id,scripture_id:el.scripture_id,
     scripture_reference:el.scripture_reference,slide_id:sl.id,slide_order:sl.sort_order,slide_type:sl.slide_type,
     output_context:sl.output_context,slide_title:sl.title,slide_body:sl.body,slide_marker:sl.marker,
     media:sl.media,layout:sl.layout});
   }
  }
  if(ids)for(const id of new Set(ids))append((await api.read('worship',id))?.body);
  else{
   const keys=await heads(api,'worship');
   for(let i=0;i<keys.length;i+=32)for(const a of await bodies(api,'worship',keys.slice(i,i+32)))append(a);
  }
  return paginate(rows,params);
 }
 if(['mindex_worship_import_sources','mindex_worship_import_candidates'].includes(name))return archive(api,name,method,params,p,direct);
 if(method==='GET'&&name==='mindex_worship_elements'&&params.get('limit')==='1'&&
    ['input_mode','content_state'].includes(params.get('select'))&&[...params.keys()].every(k=>['select','limit'].includes(k))){
  // Column capability checks need only the schema, never another service's data.
  return [];
 }
 const sections=name==='mindex_worship_sections';
 if(method==='GET'&&(sections||name==='mindex_worship_elements'&&(params.has('section_id')||params.has('element_type')))){
  const key=sections?'service_id':'section_id';
  check([...params.keys()].every(k=>['select','order','offset','limit',key].includes(k)||(!sections&&k==='element_type')),'UNSUPPORTED_FILTER');
  check(!params.has('element_type')||params.get('element_type')==='eq.praise','UNSUPPORTED_FILTER');
  const ids=params.has(key)?inFilter(params,key):null;
  const rows=[],keys=(await heads(api,'worship')).filter(h=>!sections||!ids||ids.has(h.id));
  for(let i=0;i<keys.length;i+=32)for(const a of await bodies(api,'worship',keys.slice(i,i+32))){
   for(const row of sections?a.sections:a.elements){
    if((ids&&!ids.has(row[key]))||(params.has('element_type')&&row.element_type!=='praise'))continue;
    rows.push(row);
   }
  }
  return paginate(rows,params);
 }
 if(method==='GET'&&name==='mindex_songs'){
  check(params.get('select')==='id,title,hymn_no'&&[...params.keys()].every(k=>['select','id'].includes(k)),'UNSUPPORTED_FILTER');
  return api.catalog(name,[...inFilter(params,'id')]);
 }
 if(name==='mindex_bible_verses'&&method==='GET'&&params.has('text')){
  check(params.get('is_active')==='eq.true'&&params.get('text').startsWith('ilike.')&&params.get('translation_id')?.startsWith('eq.'));
  const translation=params.get('translation_id').slice(3),start=Number(params.get('offset')||0);
  const {items,total}=await api.searchBible(translation,params.get('text').slice(6),start,Number(params.get('limit')||100));
  const pairs=[...new Map(items.map(({code,chapter})=>[code+':'+chapter,[books.indexOf(code)+1,chapter]])).values()];
  const cache=new Map(),rows=[];
  for(let i=0;i<pairs.length;i+=64){
   for(const [book,chapter,verses] of await api.chapters(translation,pairs.slice(i,i+64))){
    cache.set(books[book-1]+':'+chapter,new Map(verses.filter(v=>v.is_active).map(v=>[v.verse,v])));
   }
  }
  for(const item of items){
   const r=cache.get(item.code+':'+item.chapter)?.get(item.verse);
   check(r,'STALE_SCRIPTURE_SEARCH');rows.push(r);
  }
  rows.range=(rows.length?start+'-'+(start+rows.length-1):'*')+'/'+total;
  return rows;
 }
 const eq=k=>params.get(k)?.match(/^eq\.(.+)$/)?.[1];
 if(method==='HEAD'&&name==='mindex_songs')return heads(api,'praise');
 if(method==='GET'&&['mindex_reference_links','mindex_scriptures','mindex_sunday_calendar','mindex_worship_templates','mindex_worship_template_items','mindex_worship_services_list','mindex_worship_services','mindex_worship_service_types','mindex_bible_translations','mindex_scripture_books'].includes(name)){
  check([...params.keys()].every(k=>['select','order','offset','limit','id','is_active','date'].includes(k)||k==='service_date'&&name.startsWith('mindex_worship_services')),'UNSUPPORTED_FILTER');
  const fields=params.get('select')?.split(',');
  const summary=name==='mindex_worship_services'&&fields?.every(f=>
   /^(id|service_type_id|service_date|service_date_end|title|worship_leader|praise_leader|status|service_alias|save_revision|created_at|notes)$/.test(f));
  if(summary&&fields.length===1&&fields[0]==='id'&&params.get('limit')==='1'&&
     [...params.keys()].every(k=>['select','limit'].includes(k))&&api.worshipIds)return api.worshipIds(1);
  let rows;
  if(name==='mindex_worship_services'&&eq('id')&&params.get('select')==='id,save_revision'&&
     [...params.keys()].every(k=>['select','id','limit','offset','order'].includes(k))&&typeof api.worshipHead==='function'){
   const row=await api.worshipHead(eq('id'));
   rows=row?[row]:[];
  }
  else if(name==='mindex_reference_links'||name==='mindex_scriptures')rows=await api.catalog(name);
  else if(name==='mindex_sunday_calendar'||name.startsWith('mindex_worship_template')){
   const kind=name==='mindex_sunday_calendar'?'calendar':'template';
   const matches=(await heads(api,kind)).filter(h=>kind==='calendar'||h.label===name);
   rows=await bodies(api,kind,matches);
  }
  else if(name==='mindex_scripture_books')rows=await api.bookRows();
  else if(name==='mindex_bible_translations'){
   rows=typeof api.translationRows==='function'?await api.translationRows():[];
   if(!rows.length)rows=(await api.translations()).map(r=>({...r,translation_key:r.id,is_active:true,metadata:{}}));
  }
  else if(name==='mindex_worship_service_types'){
   const types=(await heads(api,'template')).filter(h=>h.label===name);
   rows=await Promise.all(types.map(async h=>(await api.read('template',h.id,h.revision)).body));
   if(fixture&&!rows.length)rows=[{id:'fixture',display_name:'로컬 테스트 예배',short_name:'테스트',sort_order:1,config:{}}];
  }
  else {
   const includeRevision=fields?.includes('save_revision');
   const indexed=(name==='mindex_worship_services_list'||summary)&&api.worshipList
    ?await api.worshipList(eq('id'),params.get('id')?.match(/^in[.][(]([^)]+)[)]$/)?.[1].split(','),includeRevision):null;
   if(indexed!==null)rows=indexed;
   else {
    const keys=eq('id')&&typeof api.worshipHead==='function'
     ?[await api.worshipHead(eq('id'))].filter(Boolean).map(r=>({id:r.id,revision:Math.max(1,r.save_revision)}))
     :await heads(api,'worship');
    rows=await bodies(api,'worship',keys,true,includeRevision);
    if(name==='mindex_worship_services_list')rows=rows.map(service=>{
     const ref=service.source_ref;
     if(ref==null)return {...service,has_service_document:null,has_service_document_history:null};
     const {mindexServiceDocument,mindexServiceDocumentHistory,...source_ref}=ref;
     return {...service,source_ref,has_service_document:Object.hasOwn(ref,'mindexServiceDocument'),
      has_service_document_history:Object.hasOwn(ref,'mindexServiceDocumentHistory')};
    });
   }
  }
  if(direct)rows=await direct.overlay(name,rows);
  if(eq('is_active'))rows=rows.filter(r=>String(r.is_active)===eq('is_active'));
  for(const field of ['date','service_date'])for(const filter of params.getAll(field)){
   const [op,value]=filter.split('.');
   check(['in','gte','lte','eq'].includes(op)&&value);
   rows=rows.filter(r=>op==='in'?value.slice(1,-1).split(',').includes(r[field]):op==='gte'?r[field]>=value:op==='lte'?r[field]<=value:r[field]===value);
  }
  if(name==='mindex_worship_services'&&params.get('id')?.startsWith('gt.')){
   const cursor=params.get('id').slice(3);
   check(cursor&&params.get('order')==='id.asc','UNSUPPORTED_FILTER');
   rows=rows.filter(r=>r.id>cursor);
  }else if(params.has('id')){
   const ids=eq('id')?[eq('id')]:params.get('id').match(/^in\.\(([^)]+)\)$/)?.[1].split(',');
   check(ids);rows=rows.filter(r=>ids.includes(r.id));
  }
  const overview=name==='mindex_worship_services_list'&&params.get('order')==='service_date.asc,service_type_id.asc';
  if(!overview||!sortWorshipOverview(rows)){
   for(const entry of (params.get('order')||'id.asc').split(',').reverse()){
    const [key,direction]=entry.split('.');
    rows.sort((a,b)=>(typeof a[key]==='number'&&typeof b[key]==='number'?a[key]-b[key]:String(a[key]).localeCompare(String(b[key])))*(direction==='desc'?-1:1));
   }
  }
  const offset=Number(params.get('offset'));
  return rows.slice(offset,offset+Number(params.get('limit')||1000));
 }
 if(name==='mindex_worship_elements'&&method==='GET'){
  check(params.get('select')==='id'&&params.get('limit')==='1'&&[...params.keys()].every(k=>['select','song_version_id','limit'].includes(k)),'UNSUPPORTED_FILTER');
  const ids=params.get('song_version_id')?.match(/^in[.][(]([a-fA-F0-9,-]+)[)]$/)?.[1].split(',');
  check(ids?.every(id=>/^[a-f0-9-]{36}$/i.test(id)),'UNSUPPORTED_FILTER');
  const keys=await heads(api,'worship');
  for(let i=0;i<keys.length;i+=32){
   for(const row of await bodies(api,'worship',keys.slice(i,i+32))){
    const used=row.elements.find(e=>ids.includes(e.song_version_id));
    if(used)return [{id:used.id}];
   }
  }
  return [];
 }
 if(name==='mindex_bible_verses' &&method==='GET'){
  const book_code=eq('book_code'),chapter=Number(eq('chapter'));
  check([...params.keys()].every(k=>['select','chapter','translation_id','book_code','order','is_active'].includes(k)));
  const chapterRows=typeof api.chapter==='function'?await api.chapter(eq('translation_id'),books.indexOf(book_code)+1,chapter):null;
  if(chapterRows)return chapterRows.filter(r=>!eq('is_active')||String(r.is_active)===eq('is_active'));
  const rows=await api.scripture(eq('translation_id'),books.indexOf(book_code)+1,chapter);
  return rows.map(r=>({book_code,chapter,verse:r.verse,text:r.body,verse_end:null,metadata:{},section_title:null}));
 }
 if(name==='mindex_bulletins'&&method==='GET'){
  const recent=params.get('select')==='service_id,updated_at'&&params.get('order')==='updated_at.desc';
  const history=params.get('select')===historyFields;
  if(recent||history){
   check([...params.keys()].every(k=>['select','order','offset','limit'].includes(k)||history&&['service_id','mindex_worship_services.service_type_id'].includes(k)),'UNSUPPORTED_FILTER');
   let keys=await heads(api,'bulletin');
   const services=new Map();
   if(history){
    const type=eq('mindex_worship_services.service_type_id'),except=params.get('service_id')?.match(/^neq[.](.+)$/)?.[1];
    check(type&&except,'UNSUPPORTED_FILTER');
    for(const w of await bodies(api,'worship',await heads(api,'worship'),true))
     if(w.id!==except&&w.service_type_id===type)services.set(w.id,pick(w,'service_date service_type_id'));
    keys=keys.filter(k=>services.has(k.id));
   }
   const rows=(await bodies(api,'bulletin',keys)).map(row=>recent?pick(row,'service_id updated_at'):
    {...pick(row,'service_id content'),mindex_worship_services:services.get(row.service_id)});
   return paginate(rows,params);
  }
 }
 if(name==='mindex_bulletins'&&method==='GET'&&!params.has('service_id')){
  check(params.get('select')==='service_id'&&['service_id.asc','service_id.desc'].includes(params.get('order'))&&
    [...params.keys()].every(k=>['select','order','offset','limit'].includes(k)),'UNSUPPORTED_FILTER');
  const offset=Number(params.get('offset')),limit=Number(params.get('limit')??1000);
  check([offset,limit].every(n=>Number.isSafeInteger(n)&&n>=0));
  const ids=(await heads(api,'bulletin')).map(r=>r.id).sort();
  if(params.get('order')==='service_id.desc')ids.reverse();
  return ids.slice(offset,offset+Math.min(limit,1000)).map(service_id=>({service_id}));
 }
 if(!tables.has(name))fail('Unavailable local relation '+name,'PGRST205',404);
 const [kind,key]=tables.get(name);
 check([...params.keys()].every(k=>['select',key,'revision'].includes(k)),'UNSUPPORTED_FILTER');
 const id=method==='POST'?p[key]:eq(key);
 check(id,'KEY_REQUIRED');
 const full=kind==='bulletin'&&method==='PATCH'&&object(p.content)&&object(p.layout)
   &&Object.keys(p).length===2&&Number.isSafeInteger(Number(eq('revision')))&&Number(eq('revision'))>0;
 if(full){
  const expected=Number(eq('revision'));
  const row={service_id:id,content:p.content,layout:p.layout,revision:expected+1,updated_at:new Date().toISOString()};
  const result=await api.save({kind,id,expected,requestId:crypto.randomUUID(),body:row,label:'',device:'preview',bulletinPatch:true});
  if(result.error==='REVISION_CONFLICT')return [];
  if(result.error)fail(result.error);
  return [row];
 }
 const old=await api.read(kind,id);
 if(method==='GET')return old?.body&&(!params.has('revision')||eq('revision')===String(old.revision))?[old.body]:[];
 check(method==='PATCH'||method==='POST');
 const n=method==='PATCH'?Number(eq('revision')):0;
 if(method==='PATCH'&&(!old?.body||n!==old.revision))return [];
 const row={...(n?old.body:{}),...p,revision:n+1};
 check(row[key]===id);
 if(kind==='schedule')check(/^\d{4}-(0[1-9]|1[0-2])$/.test(id)&&typeof row.events==='string'&&[...row.events].length<=12000);
 else row.updated_at=new Date().toISOString();
 if(kind==='template')check(['children','young-adult'].includes(row.department)&&(!n||row.department===old.body.department)&&object(row.layout)&&object(row.common)&&row.title&&row.effective_from);
 if(kind==='bulletin')check(object(row.content)&&object(row.layout)&&await api.revision('worship',id),'INVALID_BULLETIN');
 return await save(api,kind,id,n,crypto.randomUUID(),row)?[row]:[];
}
// Device identity is supplied by the trusted caller, never by a request header.
// The preview fallback is restricted to the isolated fixture adapter.
export default {async fetch(req,{API:binding,direct,verifiedDevice,checkDocument,requireDevice=false}){
 try{
  if(requireDevice||verifiedDevice!==undefined){
   if(typeof verifiedDevice!=='string'||!/^[0-9a-f]{64}$/.test(verifiedDevice))fail('DEVICE_REQUIRED','42501',403);
  }
  const API=verifiedDevice===undefined?binding:new Proxy(binding,{
   get(target,k){
    if(k==='save')return input=>{
     return target.save(input.device==='preview'?{...input,device:verifiedDevice}:input);
    };
    const value=target[k];
    return typeof value==='function'?value.bind(target):value;
   }
  });
  const {pathname,searchParams}=new URL(req.url);
  const p=['HEAD','GET'].includes(req.method)?{}:await req.json();
  if(pathname.startsWith('/rest/v1/rpc/')&&req.method==='POST')return Response.json(await rpc(API,pathname.slice(13),p,checkDocument,direct));
  const rows=direct&&req.method!=='GET'&&req.method!=='HEAD'
   ?await direct.write(pathname.slice(9),req.method,searchParams,p)
   :await table(API,pathname.slice(9),req.method,searchParams,p,direct,!requireDevice&&verifiedDevice===undefined);
  if(rows instanceof Response)return rows;
  if(req.method==='HEAD')return new Response(null,{headers:{'content-range':'*/'+rows.length}});
  const fields=searchParams.get('select');
  const joined=pathname==='/rest/v1/mindex_bulletins'&&fields===historyFields;
  const columns=fields?.split(',');
  const simple=fields&&/^\w+(,\w+)*$/.test(fields)&&!columns.includes('__proto__');
  const data=!fields||fields==='*'||joined?rows:rows.map(r=>{
   if(!simple)return Object.fromEntries(columns.map(k=>project(r,k)));
   const out={};
   for(const k of columns)out[k]=r[k];
   return out;
  });
  if(direct&&fields==='*')for(let i=0;i<data.length;i++)data[i]=withEditVersion(pathname.slice(9),data[i]);
  if(req.headers.get('accept')?.includes('vnd.pgrst.object')){
   if(data.length!==1)fail('JSON object requested','PGRST116',406);
   return Response.json(data[0]);
  }
  return Response.json(data,rows.range?{headers:{'content-range':rows.range}}:undefined);
 }catch(e){
  if(e instanceof Response)return e;
  // Never expose SQL or mistake a quota failure for invalid user input.
  const detail=[e?.message,e?.cause?.message].join(' ');
  if(/D1[_ :]/i.test(detail)&&/daily.*(?:limit|quota)|(?:limit|quota).*daily/i.test(detail)){
   const retry=86400-Math.floor(Date.now()/1000)%86400;
   return Response.json({code:'D1_DAILY_LIMIT',message:'오늘의 DB 사용 한도에 도달했습니다.'},
    {status:503,headers:{'Cache-Control':'no-store','Retry-After':String(retry),'X-Mindex-D1':'daily-limit'}});
  }
  return Response.json({message:'Invalid local request',code:'22023'},{status:400});
 }
}};
