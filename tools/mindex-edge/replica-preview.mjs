// Remote preview only. Replica bindings only accept reads. Synthetic settings use a separate binding.
import {api} from './api.mjs';
import bridge from './bridge.mjs';
const reads=new Set(['search_bible_verses','get_praise_catalog_index_v1','get_praise_catalog_boot_v1','get_praise_catalog_brief_v1',
 'get_praise_catalog_records_v1','get_praise_catalog_search_v1','get_praise_catalog_columns_v1','search_offering_videos_v1','get_department_assignee_context_v1','get_bulletin_editor_v1','get_bulletin_source_delta_v1','get_live_praise_delta_v1',
 'get_presenter_live_changes_v1','get_worship_service_v1','get_worship_service_if_changed_v1',
 'get_single_praise_records_v1','get_praise_storage_status_v1','get_single_praise_catalog_page_v1']);
const deny=status=>Response.json({message:'preview restricted'},{status});
function readOnly(db){
 return {prepare(sql){
  if(!/^SELECT /i.test(sql)||sql.includes(';')||/imported_state|recovery/i.test(sql))throw Error('restricted');
  return db.prepare(sql);
 },batch:stmts=>db.batch(stmts)};
}
export default {async fetch(req,env){
 if(!env.LAB_KEY||req.headers.get('x-lab-key')!==env.LAB_KEY)return deny(401);
 const path=new URL(req.url).pathname;
 const db=readOnly(env.APP);
 if(path==='/ready'&&req.method==='GET')return Response.json(await db.prepare('SELECT COUNT(*) AS n FROM heads').first());
 const prefix='/storage/v1/object/public/mindex-worship-media/';
 if(path.startsWith(prefix)&&req.method==='GET'){
  const key=decodeURIComponent(path.slice(prefix.length));
  const meta=await db.prepare('SELECT bytes,mime FROM media_objects WHERE path=?').bind(key).first();
  if(!meta||meta.bytes>52428800)return deny(404);
  if(/^shared\/backgrounds\/v1\/[\w-]+\.mp4$/.test(key)){
   const size=Number(meta.bytes);
   const headers=new Headers({'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'no-store'});
   const range=req.headers.get('range');
   let start=0,end=size-1;
   if(range!==null){
    const m=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(m?.[1]){start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))}
    else if(m?.[2])start=Math.max(0,size-Number(m[2]));
    else start=size;
    if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
    headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);
   }
   const obj=await env.MEDIA.get(key,{range:{offset:start,length:end-start+1}});
   if(!obj||obj.size!==size)return deny(404);
   return new Response(obj.body,{status:range===null?200:206,headers});
  }
  const obj=await env.MEDIA.get(key);
  if(!obj||obj.size!==meta.bytes)return deny(404);
  return new Response(obj.body,{headers:{'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});
 }
 if(req.headers.get('apikey')!=='mindex-local-adapter')return deny(401);
 // Device-local setup goes to an independent synthetic database only.
 if(req.method==='POST'&&/^[/]rest[/]v1[/]rpc[/]mindex_(state_read(_delta)?|state_write|handoff_read)_v1$/.test(path)){
  if(!env.SANDBOX)return deny(403);
  return bridge.fetch(req,{API:api({APP:env.SANDBOX})});
 }
 if(!path.startsWith('/rest/v1/')||!(['GET','HEAD'].includes(req.method)||
   req.method==='POST'&&path.startsWith('/rest/v1/rpc/')&&reads.has(path.slice(13))))return deny(403);
 return bridge.fetch(req,{API:api({APP:db,BIBLE:readOnly(env.BIBLE),HISTORY:readOnly(env.HISTORY)})});
}};
