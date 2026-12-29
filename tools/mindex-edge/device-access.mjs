import {checkDocument} from './document-check.mjs';
import {createHash,randomBytes} from 'node:crypto';
import bridge from './bridge.mjs';
const digest=s=>createHash('sha256').update(s).digest('hex');
const deny=(status,message)=>Response.json({code:'MDEVICE',message},{status,headers:{'Cache-Control':'no-store'}});
const routes=new Set(['create_worship_service_v1','delete_worship_service_v1','save_calendar_assignee_v1','get_department_assignee_context_v1','get_worship_service_v1','get_worship_service_if_changed_v1','save_worship_service_v1',
 'mindex_worship_prepare_v1','mindex_worship_snapshot_prepare_v1','mindex_state_read_v1','mindex_state_read_delta_v1','mindex_state_read_page_v1','mindex_handoff_read_v1','mindex_state_write_v1']);
export default {async fetch(req,{API,APP_ORIGIN,preCutoverSync}){
 const url=new URL(req.url);
 if(!APP_ORIGIN||req.headers.get('origin')!==APP_ORIGIN||url.protocol!=='https:')return deny(403,'ORIGIN_DENIED');
 const name=url.pathname.slice('/rest/v1/rpc/'.length);
 if(!url.pathname.startsWith('/rest/v1/rpc/')||url.search||!routes.has(name)||req.method!=='POST')return deny(404,'UNSUPPORTED_PATH');
 if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return deny(415,'JSON_REQUIRED');
 const token=req.headers.get('x-mindex-device');
 const personal=name.startsWith('mindex_');
 if((personal||token!==null)&&!/^[a-f0-9]{64}$/.test(token||''))return deny(401,'DEVICE_REQUIRED');
 // No sign-in. Without a capability never reuse another visitor's draft namespace.
 const owner=token?digest(token):randomBytes(32).toString('hex');
 try{
  const raw=await req.arrayBuffer();
  if(raw.byteLength>5000000)return deny(413,'TOO_LARGE');
  let p;
  try{p=JSON.parse(new TextDecoder().decode(raw))}catch{return deny(400,'INVALID_JSON')}
  if(!p||typeof p!=='object'||Array.isArray(p))return deny(400,'INVALID_INPUT');
  if(personal&&p.p_token!==token)return deny(403,'DEVICE_MISMATCH');
  // Only the isolated pre-cutover reader supplies this hook. Never combine
  // source catch-up and D1 client writes in the same gateway.
  if(preCutoverSync){
   if(!['mindex_state_read_v1','mindex_state_read_delta_v1','mindex_state_read_page_v1','mindex_handoff_read_v1'].includes(name)||p.p_scope!=='device')return deny(403,'SYNC_READ_ONLY');
   await preCutoverSync(token);
  }
  const internal=new Request(url,{method:'POST',body:raw});
  const result=await bridge.fetch(internal,{API,checkDocument,verifiedDevice:owner,requireDevice:true});
  const response=new Response(result.body,result);
  response.headers.set('Cache-Control','no-store');
  return response;
 }catch{return deny(503,'SAVE_UNAVAILABLE')}
}};
