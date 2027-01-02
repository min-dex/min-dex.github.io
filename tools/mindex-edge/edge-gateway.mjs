// No public route until the verified release opens a rollback window.
import access from './device-access.mjs';
import {api} from './api.mjs';
import {visibleMedia} from './media-retention.mjs';
import {reserve,publishMedia} from './rollback-media.mjs';
const origin='https://min-dex.github.io';
const root='/storage/v1/object/',bucket='mindex-worship-media/';
const fail=(status,message)=>Response.json({message},{status});
const allow='content-type,prefer,accept,range,x-mindex-write,x-mindex-device,x-upsert,x-mindex-sha256,cache-control,accept-profile,content-profile,x-client-info';
function key(path){
 const value=decodeURIComponent(path);
 if(!value||value.length>1000||/[\\\x00-\x1f]/.test(value)||value.split('/').some(k=>!k||k==='.'||k==='..'))throw Error('bad path');
 return value;
}
async function read(req,env,path){
 const file=env.CUTOVER==='preflight'?await env.APP.prepare('SELECT bytes,mime FROM media_objects WHERE path=?').bind(path).first():await visibleMedia(env.APP,path);
 if(!file)return fail(404,'NOT_FOUND');
 const size=file.bytes,range=req.headers.get('range');
 const headers=new Headers({'Content-Type':file.mime||'application/octet-stream','Accept-Ranges':'bytes',
  'Cache-Control':'no-store','Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff'});
 let start=0,end=size-1;
 if(range!==null){
  const m=/^bytes=(\d*)-(\d*)$/.exec(range);
  if(m?.[1]){start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))}
  else if(m?.[2])start=Math.max(0,size-Number(m[2]));
  else start=size;
  if(start>end||!Number.isSafeInteger(start))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);
 }
 headers.set('Content-Length',String(end-start+1));
 const obj=req.method==='HEAD'?await env.VIDEO.head(path):await env.VIDEO.get(path,range===null?{}:{range:{offset:start,length:end-start+1}});
 if(!obj||obj.size!==size)return fail(503,'MEDIA_UNAVAILABLE');
 return new Response(req.method==='HEAD'?null:obj.body,{headers,status:range===null?200:206});
}
async function upload(req,env,path){
 if(req.headers.get('x-mindex-write')!=='1')return fail(409,'MINDEX_UPDATE_REQUIRED');
 if(req.headers.get('x-upsert')==='true')return fail(409,'IMMUTABLE_MEDIA');
 const query=new URL(req.url).searchParams;
 if(query.has('videoStep'))return multipart(req,env,path,query);
 const bytes=Number(req.headers.get('content-length')),mime=req.headers.get('content-type');
 const sha256=req.headers.get('x-mindex-sha256');
 if(!req.body||!Number.isSafeInteger(bytes)||bytes<1||bytes>52428800)return fail(413,'MEDIA_SIZE');
 if(!mime||!/^[-+.\w]+\/[-+.\w]+$/.test(mime)||!sha256||!/^[a-f0-9]{64}$/.test(sha256))return fail(400,'BAD_MANIFEST');
 // Check the digest while streaming to a private temporary key. Malformed
 // requests must not leave an unresolved reservation in the replay journal.
 const temp='temp/'+crypto.randomUUID();
 const staged=await env.STAGING.put(temp,req.body,{sha256,httpMetadata:{contentType:mime}});
 try{
  if(staged?.size!==bytes)return fail(400,'BAD_LENGTH');
  return await publishStaged(env,path,temp,staged,bytes,mime,sha256);
 }finally{await env.STAGING.delete(temp)}
}
const videoChunk=8*1024*1024;
async function multipart(req,env,path,query){
 const bytes=Number(query.get('videoBytes')),step=query.get('videoStep');
 if(!path.startsWith('services/')||!path.toLowerCase().endsWith('.mp4')||
    !Number.isSafeInteger(bytes)||bytes<=52428800||bytes>500*1024*1024)return fail(413,'MEDIA_SIZE_OR_FORMAT');
 const key=step==='start'?crypto.randomUUID():query.get('videoUpload')?.slice(0,36);
 if(!key||!/^[-a-f0-9]{36}$/.test(key))return fail(400,'BAD_UPLOAD');
 const mime='video/mp4',temp='multipart/'+key+'/'+bytes+'/'+path;
 if(step==='start'){
  if(await env.VIDEO.head(path))return fail(409,'IMMUTABLE_MEDIA');
  const {uploadId}=await env.STAGING.createMultipartUpload(temp,{httpMetadata:{contentType:mime}});
  return Response.json({uploadId:key+uploadId});
 }
 const id=query.get('videoUpload').slice(36);
 if(!id||id.length>2048)return fail(400,'BAD_UPLOAD');
 const session=env.STAGING.resumeMultipartUpload(temp,id);
 if(step==='abort'){await session.abort();return Response.json({aborted:true})}
 const count=Math.ceil(bytes/videoChunk),length=Number(req.headers.get('content-length'));
 if(step!=='complete'){
  const n=Number(step);
  if(!Number.isInteger(n)||n<1||n>count||length!==Math.min(videoChunk,bytes-(n-1)*videoChunk))return fail(400,'BAD_PART');
  const data=await req.arrayBuffer();
  if(data.byteLength!==length||(n===1&&new TextDecoder().decode(data.slice(4,8))!=='ftyp'))return fail(400,'BAD_VIDEO');
  const sha=await crypto.subtle.digest('SHA-256',data);
  if(hex(sha)!==req.headers.get('x-mindex-sha256'))return fail(400,'BAD_CHECKSUM');
  return Response.json(await session.uploadPart(n,data));
 }
 if(!length||length>16384)return fail(400,'BAD_MANIFEST');
 const parts=await req.json();
 if(!Array.isArray(parts)||parts.length!==count||parts.some((p,i)=>p?.partNumber!==i+1||typeof p.etag!=='string'))return fail(400,'BAD_MANIFEST');
 const sha256=req.headers.get('x-mindex-sha256');
 if(!/^[a-f0-9]{64}$/.test(sha256||''))return fail(400,'BAD_CHECKSUM');
 const staged=await session.complete(parts);
 try{
  if(staged.size!==bytes)return fail(400,'BAD_LENGTH');
  // R2 verifies the client digest during conditional PUT without Worker CPU hashing.
  return await publishStaged(env,path,temp,staged,bytes,mime,sha256);
 }finally{
  if((await env.STAGING.head(temp))?.etag===staged.etag)await env.STAGING.delete(temp);
 }
}
function hex(buffer){return Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,'0')).join('')}
async function publishStaged(env,path,temp,staged,bytes,mime,sha256){
  const entry=await reserve(env.APP,path,bytes,mime,sha256);
  if(!entry.ready){
   const copy=await env.STAGING.get(temp,{onlyIf:{etagMatches:staged.etag}});
   if(!copy?.body)return fail(503,'STAGING_LOST');
   await env.VIDEO.put(path,copy.body,{sha256,onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:mime}});
  }
  const meta=await env.VIDEO.head(path);
  if(!meta||meta.size!==bytes||meta.checksums.toJSON().sha256!==sha256||meta.httpMetadata.contentType!==mime)return fail(409,'MEDIA_CONFLICT');
  if(!entry.ready)await publishMedia(env.APP,entry);
  if(!await visibleMedia(env.APP,path))return fail(409,'MEDIA_RETIRED');
  return Response.json({Key:bucket+path});

}
// Only the two durable preparation variants and the service CAS benefit
// from multiple D1 round trips. Keep WebSockets, reads and media at ingress.
const writerPaths=new Set(['mindex_worship_prepare_v1','mindex_worship_snapshot_prepare_v1','save_worship_service_v1']
 .map(name=>'/rest/v1/rpc/'+name));
function writerRequest(req,url){
 return req.method==='POST'&&!url.search&&writerPaths.has(url.pathname);
}
export function writerFetch(req,env){
 if(!writerRequest(req,new URL(req.url)))return fail(404,'UNSUPPORTED_PATH');
 if(env.WORSHIP_WRITER||!env.APP||!env.HISTORY||env.WORSHIP_LIST!=='1'||env.EDIT_GUARDS!=='required')
  return fail(503,'WRITER_CLOSED');
 return gatewayFetch(req,env);
}
async function route(req,env,serverSchedule){
 const url=new URL(req.url),path=url.pathname;
 if(env.CUTOVER==='media-only'){
  if(url.protocol!=='https:'||!['GET','HEAD'].includes(req.method)||!path.startsWith(root+'public/'+bucket))return fail(409,'MINDEX_UPDATE_REQUIRED');
  return read(req,env,key(path.slice((root+'public/'+bucket).length)));
 }
 const preview=env.CUTOVER==='preflight';
 if(preview){
  const safeRead=['GET','HEAD'].includes(req.method)&&/^\/(rest\/v1\/mindex_|storage\/v1\/object\/public\/)/.test(path);
  const safeRpc=req.method==='POST'&&/^\/rest\/v1\/rpc\/(get_|search_|mindex_remote_outputs$|mindex_monitor_presence$)/.test(path);
  if(!safeRead&&!safeRpc)return fail(403,'PREFLIGHT_READ_ONLY');
 }
 if((!preview&&(env.CUTOVER!=='active'||env.ROLLBACK_CAPTURE!=='1'))||url.protocol!=='https:')return fail(503,'CUTOVER_CLOSED');
 if(['GET','HEAD'].includes(req.method)&&path.startsWith(root+'public/'+bucket))return read(req,env,key(path.slice((root+'public/'+bucket).length)));
 if(req.headers.get('origin')!==origin)return fail(403,'ORIGIN_DENIED');
 if(req.method==='HEAD'&&path==='/rest/v1/mindex_connect'&&!url.search)
  return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Headers':allow,'Access-Control-Allow-Methods':'GET, HEAD, POST, PATCH, DELETE','Access-Control-Max-Age':'300'}});
 if(path.startsWith(root+bucket)&&req.method==='POST')return upload(req,env,key(path.slice((root+bucket).length)));
 // Never resubmit a write on a failed binding. Only the client's durable
 // pending journal can retry it with the original id and revision.
 if(!preview&&env.WORSHIP_WRITER&&writerRequest(req,url)){
  if(env.WORSHIP_LIST!=='1'||env.EDIT_GUARDS!=='required')return fail(503,'WRITER_CLOSED');
  return env.WORSHIP_WRITER.fetch(req);
 }
 return access.fetch(req,{policyKey:!preview&&env.OPERATIONS_INDEX==='1'&&env.POLICY_ADMIN_KEY,serverSchedule:!preview&&serverSchedule,API:api(env),APP_ORIGIN:origin,DIRECT:preview?undefined:env.APP,REALTIME:env.REALTIME});
}
export async function gatewayFetch(req,env,serverSchedule=false){
 let r;
 try{r=await route(req,env,serverSchedule)}catch{r=fail(503,'EDGE_UNAVAILABLE')}
 if(r.status===101)return r;
 const headers=new Headers(r.headers);
 headers.set('Vary','Origin');
 if(req.headers.get('origin')===origin){
  headers.set('Access-Control-Allow-Origin',origin);
  headers.set('Access-Control-Expose-Headers','content-range,retry-after,x-mindex-d1');
 }
 return new Response(r.body,{headers,status:r.status});
}
export default {fetch:(req,env)=>gatewayFetch(req,env)};
