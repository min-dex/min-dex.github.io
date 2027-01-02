import {managePolicy} from './policy-admin.mjs';
import {checkDocument} from './document-check.mjs';
import {createHash,randomBytes} from 'node:crypto';
import bridge from './bridge.mjs';
import {runtimeTable,directWrite,overlay} from './direct.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
const deny=(status,message)=>Response.json({code:'MDEVICE',message},{status,headers:{'Cache-Control':'no-store'}});
const relations=new Set(['mindex_bulletins','mindex_bulletin_templates','mindex_bulletin_monthly_schedules']);
const readable=new Set([...relations,'mindex_worship_presenter_slides','mindex_bible_translations','mindex_bible_verses','mindex_reference_links',
 'mindex_scripture_books','mindex_scriptures','mindex_songs','mindex_sunday_calendar','mindex_worship_elements',
 'mindex_worship_import_candidates','mindex_worship_import_sources','mindex_worship_sections','mindex_worship_service_types',
 'mindex_worship_services','mindex_worship_services_list','mindex_worship_template_items','mindex_worship_templates']);
const routes=new Set(['get_manuals_v1','save_operations_policy_v1','get_home_overview_v1','get_recent_edits_v1','get_calendar_plan_v1','save_single_praise_record_v1','mutate_single_praise_v1','get_single_praise_records_v1','get_bulletin_editor_v1','get_bulletin_source_delta_v1',
 'get_praise_catalog_search_v1','get_praise_catalog_columns_v1','get_praise_catalog_brief_v1','get_praise_catalog_records_v1',
 'get_praise_catalog_boot_v1','get_praise_catalog_index_v1','get_praise_storage_status_v1','get_single_praise_catalog_page_v1',
 'get_live_praise_delta_v1','get_presenter_live_changes_v1','search_bible_verses','search_offering_videos_v1','create_worship_service_v1','delete_worship_service_v1','save_calendar_assignee_v1','get_department_assignee_context_v1','get_worship_service_v1','get_worship_service_if_changed_v1','save_worship_service_v1',
 'mindex_worship_prepare_v1','mindex_worship_snapshot_prepare_v1','mindex_state_read_v1','mindex_state_read_delta_v1','mindex_state_read_page_v1','mindex_handoff_read_v1','mindex_state_write_v1']);
export default {async fetch(req,{API,policyKey,serverSchedule=false,APP_ORIGIN,preCutoverSync,DIRECT,REALTIME}){
 const url=new URL(req.url);
 const read=['HEAD','GET'].includes(req.method);
 const origin=req.headers.get('origin');
 if(!APP_ORIGIN||url.protocol!=='https:'||(origin!==APP_ORIGIN&&!(read&&!origin&&url.origin===APP_ORIGIN)))return deny(403,'ORIGIN_DENIED');
 if(REALTIME&&!preCutoverSync&&origin===APP_ORIGIN&&!url.search){
  const socket=['/socket','/notices'].includes(url.pathname)&&req.method==='GET'&&req.headers.get('upgrade')?.toLowerCase()==='websocket';
  const rpc=/^\/rest\/v1\/rpc\/mindex_(remote_(admin_login|admin|entry|output|outputs|guest)|monitor_(register|ping|presence))$/.test(url.pathname);
  if(socket||rpc&&req.method==='POST'&&req.headers.get('content-type')?.split(';')[0].trim()==='application/json'){
   const headers=new Headers(socket?{Upgrade:'websocket'}:{'Content-Type':'application/json'});
   let body;
   if(!socket){
    if(Number(req.headers.get('content-length'))>8192)return deny(413,'REQUEST_TOO_LARGE');
    body=await req.text();
    if(body.length>8192)return deny(413,'REQUEST_TOO_LARGE');
   }
   return REALTIME.fetch(new Request('https://private'+url.pathname,{method:req.method,headers,body}));
  }
 }
 if(!url.pathname.startsWith('/rest/v1/'))return deny(404,'UNSUPPORTED_PATH');
 const path=url.pathname.slice(9),rpc=path.startsWith('rpc/'),name=rpc?path.slice(4):path;
 const direct=DIRECT&&runtimeTable(name)&&!preCutoverSync;
 const dependencies=DIRECT&&!preCutoverSync&&rpc&&['get_bulletin_source_delta_v1','get_bulletin_editor_v1','save_calendar_assignee_v1','get_department_assignee_context_v1'].includes(name);
 if(rpc?(url.search||!routes.has(name)||req.method!=='POST'):
    (!readable.has(name)||(!read&&(direct?!(name==='mindex_reference_links'?['POST','DELETE']:['PATCH']).includes(req.method):(!relations.has(name)||!['POST','PATCH'].includes(req.method))))))return deny(404,'UNSUPPORTED_PATH');
 if(!read&&req.method!=='DELETE'&&req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return deny(415,'JSON_REQUIRED');
 const mutation=!read&&(!rpc||/^(save_|create_|delete_|mutate_|mindex_state_write_|mindex_worship_)/.test(name));
 if(mutation&&req.headers.get('x-mindex-write')!=='1')return Response.json({
  code:'MINDEX_UPDATE_REQUIRED',message:'민덱스를 업데이트한 뒤 다시 저장해 주세요. 기존 버전에서는 저장할 수 없습니다.'
 },{status:409,headers:{'Cache-Control':'no-store'}});
 const token=req.headers.get('x-mindex-device');
 const personal=rpc&&name.startsWith('mindex_');
 if(token!==null&&!/^[a-f0-9]{64}$/.test(token||''))return deny(401,'DEVICE_REQUIRED');
 // No sign-in. Without a capability never reuse another visitor's draft namespace.
 const owner=token?digest(token):randomBytes(32).toString('hex');
 try{
  const raw=await req.arrayBuffer();
  if(raw.byteLength>5000000)return deny(413,'TOO_LARGE');
  let p;
  try{p=read||req.method==='DELETE'?{}:JSON.parse(new TextDecoder().decode(raw))}catch{return deny(400,'INVALID_JSON')}
  if(!p||typeof p!=='object'||(Array.isArray(p)&&!(direct&&name==='mindex_reference_links'&&req.method==='POST')))return deny(400,'INVALID_INPUT');
  if(name==='get_manuals_v1'){
   if(!API.policyEnabled||preCutoverSync)return deny(404,'UNSUPPORTED_PATH');
   if(!Number.isInteger(p.year)||p.year<2000||p.year>2199)return deny(400,'INVALID_YEAR');
   const policy=await API.operationsPolicy();
   return Response.json({manuals:policy[p.year]?.manuals||{}},{headers:{'Cache-Control':'no-store'}});
  }
  if(name==='save_operations_policy_v1'&&!preCutoverSync)return await managePolicy(DIRECT,policyKey,p);
  if(serverSchedule&&name==='create_worship_service_v1'){
   const ref=p.req?.metadataPatch?.source_ref;
   if(ref?.auto_generated||ref?.created_from==='mindex_auto_schedule'){
    // Let already-committed requests replay after a cutover, never create a second slot.
    if(!p.req?.serviceId||!await API.revision('worship',p.req.serviceId))return deny(409,'SERVER_SCHEDULE_OWNS_CREATION');
   }
  }
  const shared=rpc&&/^mindex_state_(read|write|read_page|read_delta)_v1$/.test(name)&&p.p_scope==='shared';
  if(personal&&!shared&&!token)return deny(401,'DEVICE_REQUIRED');
  if(personal&&!shared&&p.p_token!==token)return deny(403,'DEVICE_MISMATCH');
  // Only the isolated pre-cutover reader supplies this hook. Never combine
  // source catch-up and D1 client writes in the same gateway.
  if(preCutoverSync){
   if(!['mindex_state_read_v1','mindex_state_read_delta_v1','mindex_state_read_page_v1','mindex_handoff_read_v1'].includes(name)||p.p_scope!=='device')return deny(403,'SYNC_READ_ONLY');
   await preCutoverSync(token);
  }
  // In-process bridge only. Reuse the validated JSON and forward only Accept.
  const internal={url:url.href,method:req.method,headers:new Headers({accept:req.headers.get('accept')||'*/*'}),json:async()=>p};
  const result=await bridge.fetch(internal,{API,checkDocument,direct:direct||dependencies?{clock:()=>DIRECT.prepare('SELECT n FROM reverse_direct_count WHERE id=1').first('n'),write:(...args)=>directWrite(DIRECT,API,...args),overlay:(...args)=>overlay(DIRECT,...args)}:null,verifiedDevice:owner,requireDevice:true});
  if((serverSchedule||API.policyEnabled)&&result.ok&&req.method==='GET'&&name==='mindex_worship_service_types'){
   const types=await result.json();
   const policy=await API.operationsPolicy?.()||{};
   const plans=Object.fromEntries(Object.entries(policy).map(([year,{special,styles,features,themeWeeks,closing,waitingVideos}])=>[year,{special,styles,features,themeWeeks,closing,waitingVideos}]));
   const mark=(row,i=0)=>({...row,...(serverSchedule?{server_schedule:true}:{}),...(i===0&&API.policyEnabled?{annual_plans:plans}:{})});
   return Response.json(Array.isArray(types)?types.map(mark):mark(types),{headers:{'Cache-Control':'no-store'}});
  }
  // Successful RPC responses are created locally by Response.json with mutable headers.
  const response=rpc&&result.ok?result:new Response(result.body,result);
  response.headers.set('Cache-Control','no-store');
  return response;
 }catch{return deny(503,'SAVE_UNAVAILABLE')}
}};
