// Restricted to isolated synthetic MP4 fixtures. The preview proxy strips the multipart envelope.
const root='/storage/v1/object/',bucket='mindex-worship-media';
const valid=k=>/^services\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/\d+-lab\.mp4$/.test(k);
const error=status=>Response.json({message:'Lab media rejected'},{status});
// Only the loopback gateway can set these internal headers. An incomplete upload
// is unreachable via the public path, even when two clients race on the same key.
async function multipart(req,store,key,mode,size){
 if(mode==='start'){
  if(await store.head(key))return error(409);
  const target=key+'.'+crypto.randomUUID();
  const {uploadId}=await store.createMultipartUpload(target,{httpMetadata:{contentType:'video/mp4'}});
  return Response.json({target,uploadId});
 }
 const target=req.headers.get('x-target'),id=req.headers.get('x-upload-id');
 if(!target?.startsWith(key+'.')||!/^[-a-f0-9]{36}$/.test(target.slice(key.length+1))||!id)return error(400);
 const upload=store.resumeMultipartUpload(target,id);
 if(mode==='abort'){
  await upload.abort();
  return Response.json({});
 }
 if(mode==='part'){
  const part=Number(req.headers.get('x-number'));
  if(!Number.isInteger(part)||part<1||part>10||size<1||size>5242880)return error(400);
  const result=await upload.uploadPart(part,req.body);
  return Response.json({partNumber:part,etag:result.etag});
 }
 if(mode!=='finish'||size>8192)return error(400);
 const parts=await req.json();
 if(!Array.isArray(parts)||!parts.length||parts.length>10||parts.some((part,i)=>part.partNumber!==i+1))return error(400);
 const result=await upload.complete(parts);
 const marker=await store.put(key,'',{onlyIf:{etagDoesNotMatch:'*'},customMetadata:{target}});
 if(!marker){await store.delete(target);return error(409)}
 return Response.json({Key:bucket+'/'+key,Id:key,bytes:result.size});
}
export async function video(req,env){
 if(!env.LAB_KEY||req.headers.get('x-lab-key')!==env.LAB_KEY)return error(401);
 if(!env.VIDEO)return error(503);
 const path=new URL(req.url).pathname.slice(root.length);
 if(path.startsWith('public/'+bucket+'/')&&['GET','HEAD'].includes(req.method)){
  const key=path.slice(8+bucket.length);
  if(!valid(key))return error(403);
  const marker=await env.VIDEO.head(key);
  const target=marker?.customMetadata?.target||key;
  const obj=target===key?marker:await env.VIDEO.head(target);
  if(!obj)return error(404);
  const size=obj.size;
  const headers=new Headers({'Content-Type':'video/mp4','Accept-Ranges':'bytes','Cache-Control':'no-store','ETag':obj.httpEtag});
  const range=req.headers.get('range');
  let start=0,end=size-1;
  if(range){
   const m=/^bytes=(\d*)-(\d*)$/.exec(range);
   if(m&&m[1]){start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))}
   else if(m&&m[2])start=Math.max(0,size-Number(m[2]));
   else start=size;
   if(start>end||!Number.isSafeInteger(start))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
   headers.set('Content-Range','bytes '+start+'-'+end+'/'+size);
  }
  const length=end-start+1;
  headers.set('Content-Length',String(length));
  const data=req.method==='HEAD'?null:await env.VIDEO.get(target,{range:{offset:start,length},onlyIf:{etagMatches:obj.etag}});
  if(req.method!=='HEAD'&&!data?.body)return error(412);
  return new Response(data?.body||null,{headers,status:range?206:200});
 }
 if(req.headers.get('apikey')!=='mindex-local-adapter')return error(401);
 if(req.method==='DELETE'&&path===bucket){
  const {prefixes}=await req.json();
  if(!Array.isArray(prefixes)||prefixes.length!==1||!valid(prefixes[0]))return error(403);
  const target=(await env.VIDEO.head(prefixes[0]))?.customMetadata?.target;
  await env.VIDEO.delete(prefixes[0]);
  if(target?.startsWith(prefixes[0]+'.'))await env.VIDEO.delete(target);
  return Response.json([{name:prefixes[0]}]);
 }
 const key=path.slice(bucket.length+1),size=Number(req.headers.get('content-length'));
 if(req.method!=='POST'||!path.startsWith(bucket+'/')||!valid(key)||req.headers.get('content-type')!=='video/mp4')return error(403);
 const mode=req.headers.get('x-part-mode');
 if(mode)return multipart(req,env.VIDEO,key,mode,size);
 if(!size||size>52428800)return error(413);
 const saved=await env.VIDEO.put(key,req.body,{httpMetadata:{contentType:'video/mp4'},onlyIf:{etagDoesNotMatch:'*'}});
 return saved?Response.json({Key:bucket+'/'+key,Id:key}):error(409);
}
export default {fetch:video};
