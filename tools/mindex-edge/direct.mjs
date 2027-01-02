import {createHash,randomUUID} from 'node:crypto';
const links='mindex_reference_links',archive='mindex_worship_import_sources',types='mindex_worship_service_types';
const calendar='mindex_sunday_calendar',scriptures='mindex_scriptures';
const fields=new Map([
 [calendar,['note','church_schedule','nursery_prayer','preacher','liturgical_color','first_reading','psalm','second_reading','gospel']],
 [scriptures,['title','book_code','book','reference','translation','text','memo']],
 [links,['title','url','sort_order','is_active','group_name']],
 [archive,['raw_payload']],
 [types,['display_name','short_name','group_key','sort_order','default_output_context','chromakey_enabled','config']]
]);
// Keep replica ingestion unchanged. These two sources already have their own base stores.
export const directTable=name=>fields.has(name)&&name!==calendar&&name!==scriptures;
export const runtimeTable=name=>fields.has(name);
const hash=s=>createHash('sha256').update(s).digest('hex');
function requireValue(ok){if(!ok)throw Error('invalid direct edit')}
function stable(x){
 if(Array.isArray(x))return x.map(stable);
 return x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
}
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function decode(row){
 requireValue(hash(row.payload)===row.digest);
 const op=JSON.parse(row.payload);
 requireValue(op.name===row.source&&fields.has(op.name)&&op.seq===row.seq);
 return op;
}
export const seedDDL='CREATE TABLE IF NOT EXISTS reverse_direct_seed(source TEXT,id TEXT,at TEXT NOT NULL,payload TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(source,id)) WITHOUT ROWID';
export async function stageDirect(db,name,id,doc,at){
 requireValue(fields.has(name)&&typeof id==='string'&&id&&(doc===null||doc?.id===id)&&/^\d{16}$/.test(at));
 if(await db.prepare("SELECT 1 FROM sqlite_master WHERE name='reverse_window'").first())throw Error('cutover already started');
 await db.prepare(seedDDL).run();
 const payload=JSON.stringify(doc);
 await db.prepare('INSERT INTO reverse_direct_seed VALUES(?,?,?,?,?) ON CONFLICT(source,id) DO UPDATE SET at=excluded.at,payload=excluded.payload,digest=excluded.digest WHERE excluded.at>at')
  .bind(name,id,at,payload,hash(payload)).run();
 const row=await db.prepare('SELECT payload,digest FROM reverse_direct_seed WHERE source=? AND id=?').bind(name,id).first();
 requireValue(row.payload===payload&&row.digest===hash(payload));
}
export async function overlay(db,name,rows,id){
 if(!db||!fields.has(name))return rows;
 const map=new Map(rows.map(row=>[row.id,row]));
 const seeds=await db.prepare('SELECT id,payload,digest FROM reverse_direct_seed WHERE source=?'+(id?' AND id=?':'')).bind(name,...(id?[id]:[])).all();
 for(const seed of seeds.results){
  requireValue(hash(seed.payload)===seed.digest);
  const row=JSON.parse(seed.payload);
  if(row)map.set(seed.id,row);else map.delete(seed.id);
 }
 const {results}=await db.prepare('SELECT * FROM reverse_direct WHERE source=? ORDER BY seq').bind(name).all();
 for(const event of results)for(const {key,after} of decode(event).changes){
  if(id&&id!==key)continue;
  if(after)map.set(key,{...map.get(key),...after,id:key});
  else map.delete(key);
 }
 return [...map.values()];
}
// Only include editable columns. A calendar edit guards one cell, not the entire date.
export function withEditVersion(name,row){
 if(!row||![calendar,scriptures,links].includes(name))return row;
 const cols=fields.get(name);
 const token=keys=>hash(JSON.stringify([name,row.id,keys.map(k=>[k,row[k]??null])]));
 return {...row,_edit:name===calendar?Object.fromEntries(cols.map(k=>[k,token([k])])):token(cols)};
}
const conflict=()=>Response.json({code:'EDIT_CONFLICT',message:'다른 곳에서 변경됐습니다. 입력을 유지하고 다시 확인해 주세요.'},{status:409});
export async function directWrite(db,api,name,method,params,p){
 const eq=k=>params.get(k)?.match(/^eq\.(.+)$/s)?.[1];
 const id=eq('id'),cols=fields.get(name);
 const seq=await db.prepare('SELECT coalesce(max(seq),0)+1 n FROM reverse_direct').first('n');
 const changes=[],result=[];
 const input=Array.isArray(p)?p:[p];
 const expected=input.map(item=>method==='DELETE'&&params.has('_expected')?eq('_expected')||null:item?._expected);
 const guarded=expected.some(value=>value!==undefined);
 if(api.editGuards&&!guarded&&(name===calendar||name===scriptures||
     (name===links&&(method==='DELETE'||params.has('on_conflict')))))return conflict();
 if(guarded){
  if(![calendar,scriptures,links].includes(name)||expected.some(v=>typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v)))return conflict();
  const clean=input.map(({_expected,...item})=>item);
  p=Array.isArray(p)?clean:clean[0];
 }
 if(name===calendar||name===scriptures){
  if(method!=='PATCH'||!id||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)||
     ![...params.keys()].every(k=>['id','select'].includes(k))||Array.isArray(p)||
     !Object.keys(p).every(k=>cols.includes(k))||
     (name===calendar?(Object.keys(p).length!==1||typeof Object.values(p)[0]!=='string'):
       (!cols.every(k=>typeof p[k]==='string'||(['book_code','memo'].includes(k)&&p[k]===null))||!p.title.trim())))
   return Response.json({message:'INVALID_INPUT'},{status:400});
 }
 const items=Array.isArray(p)?p:[p];
 requireValue(items.length>0&&items.length<=1000);
 // A reorder can submit the entire list. Read the catalog and journal once.
 const index=name===links?new Map((await overlay(db,name,await api.catalog(name))).map(row=>[row.id,row])):null;
 if(guarded&&name===links&&method==='POST'){
  if(index.size!==items.length||params.get('on_conflict')!=='id')return conflict();
  // The client supplies intended order. Assign canonical, gap-spaced positions atomically.
  items.forEach((item,i)=>item.sort_order=(i+1)*10);
 }
 const seen=new Set();
 for(const [i,item] of items.entries()){
  requireValue(item&&typeof item==='object'&&Object.keys(item).every(k=>cols.includes(k)||(name===links&&k==='id')));
  const key=method==='POST'?item.id??randomUUID():id;
  requireValue(typeof key==='string'&&key.length>0&&key.length<=120&&!seen.has(key));
  seen.add(key);
  const old=index?index.get(key):(await overlay(db,name,name===scriptures?await api.catalog(name,[key]):
    [(await api.read(name===archive?'archive':name===calendar?'calendar':'template',key))?.body].filter(Boolean),key))[0];
  if(old)requireValue(old.id===key);
  if(guarded){
   const version=withEditVersion(name,old)?._edit;
   if(expected[i] !== (name===calendar?version?.[Object.keys(item)[0]]:version))return conflict();
  }
  let next;
  if(name===calendar||name===scriptures){
   if(!old)return conflict();
   next={...old,...item};
  }else if(name===links){
   requireValue(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key));
   if(method==='DELETE'){
    if(!old)continue;
    next=null;
   }else{
    requireValue(method==='POST'&&typeof item.title==='string'&&typeof item.url==='string'&&/^https?:\/\//i.test(item.url)&&Number.isInteger(item.sort_order)&&typeof item.is_active==='boolean'&&(item.group_name==null||typeof item.group_name==='string'));
    if(params.get('on_conflict')==='id'&&!old)return conflict();
    if(old&&params.get('on_conflict')!=='id')return conflict();
    next={group_name:null,...old,...item,id:key};
   }
  }else{
   requireValue(method==='PATCH'&&old);
   if(name===archive){
    if(old.updated_at!==eq('updated_at'))return [];
    const leader=item.raw_payload?.service?.leader;
    requireValue(typeof leader==='string'&&leader.length<=200&&!/[\r\n]/.test(leader));
    const raw=old.raw_payload;
    next={...old,raw_payload:{...raw,service:{...raw?.service,leader}},
     updated_at:new Date(Math.max(Date.now(),Date.parse(old.updated_at)+1)).toISOString()};
   }else{
    requireValue(old.display_name&&item.config&&typeof item.config==='object'&&!Array.isArray(item.config));
    const merged={...old,...item};
    requireValue(['display_name','short_name','group_key'].every(k=>typeof merged[k]==='string')&&
     ['auto','chromakey','fullscreen'].includes(merged.default_output_context)&&
     typeof merged.chromakey_enabled==='boolean'&&Number.isInteger(merged.sort_order));
    if(!same(old.config,JSON.parse(eq('config'))))return [];
    next={...old,...item};
   }
  }
  const project=row=>row&&Object.fromEntries(cols.map(k=>[k,row[k]??null]));
  const before=project(old??null),after=project(next);

  if(same(before,after)&&name===archive)next=old;
  if(next)result.push(next);
  if(!same(before,after))changes.push({key,before,after:after&&name===archive?{...after,updated_at:next.updated_at}:after});
 }
 if(changes.length){
  const payload=JSON.stringify({seq,name,changes});
  requireValue(Buffer.byteLength(payload)<1900000);
  const saved=await db.prepare('INSERT OR IGNORE INTO reverse_direct SELECT ?,?,?,? WHERE (SELECT sealed FROM reverse_window WHERE id=1)=0')
   .bind(seq,name,payload,hash(payload)).run();
  if(!saved.meta.changes)return conflict();
 }
 return result;
}
export async function directSQL(db,param){
 const {results}=await db.prepare('SELECT * FROM reverse_direct ORDER BY seq').all();
 if(results.length!==await db.prepare('SELECT n FROM reverse_direct_count WHERE id=1').first('n'))throw Error('incomplete direct journal');
 const lines=[];
 for(const [i,event] of results.entries()){
  const {seq,name,changes}=decode(event);
  requireValue(seq===i+1);
  const cols=fields.get(name),table='public.'+name;
  for(const {key,before,after} of changes){
   const id=param(key)+(name===types?'':'::uuid');
   const verify=value=>{
    const doc=value&&Object.fromEntries(cols.map(k=>[k,value[k]]));
    lines.push("IF (SELECT to_jsonb(t) FROM (SELECT "+cols.join(',')+" FROM "+table+" WHERE id="+id+") t) IS DISTINCT FROM "+param(doc)+"::jsonb THEN RAISE EXCEPTION 'direct restore mismatch "+seq+"'; END IF;");
   };
   verify(before);
   requireValue(name===links||(before&&after));
   if(!after)lines.push('DELETE FROM '+table+' WHERE id='+id+';');
   else{
    const source='jsonb_populate_record(NULL::'+table+','+param(after)+'::jsonb)';
    if(!before)lines.push('INSERT INTO '+table+'(id,'+cols+') SELECT '+id+','+cols+' FROM '+source+';');
    else lines.push('UPDATE '+table+' SET ('+cols+')=(SELECT '+cols+' FROM '+source+') WHERE id='+id+';');
   }
   verify(after);
  }
 }
 return lines;
}
