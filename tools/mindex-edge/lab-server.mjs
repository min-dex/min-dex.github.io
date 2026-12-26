import {createRequire} from 'node:module';
const {WebSocket,WebSocketServer}=createRequire(import.meta.url)('ws');
import {createServer} from 'node:https';
import {readFileSync} from 'node:fs';
import {sendLabRequest} from './praise-transport.mjs';
import {staticAsset} from './preview.mjs';
const dir=process.argv[2];
if(!/^\/private\/tmp\/mindex-lab-[a-zA-Z0-9]{6}$/.test(dir))throw Error('Unexpected session');
const key=readFileSync(dir+'/.dev.vars','utf8').trim().split('=')[1];
const identity=process.argv[3]==='--identity';
const replica=process.argv[3]==='--replica';
const base=replica?'http://127.0.0.1:18701':'http://127.0.0.1:18691';
const ready=await fetch(base+'/ready',{headers:{'x-lab-key':key}});
if(!ready.ok||!Number.isInteger((await ready.json()).n))throw Error('remote readiness '+ready.status);
const denied=await fetch(base+'/ready');
if(denied.status!==401)throw Error('Missing gateway protection');
let origin;
const localR2=process.argv[3]==='--local-r2';
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare'); const sim=localR2?new Miniflare(convertV4MiniflareOptions({
 modules:true,scriptPath:new URL('lab-video.mjs',import.meta.url).pathname,compatibilityDate:'2026-03-01',
 r2Buckets:['VIDEO'],bindings:{LAB_KEY:key}
})):null;
async function parallelUpload(send,url,headers,bytes){
 const call=async (mode,body,extra={})=>{
  const started=performance.now();
  const response=await send(url,{method:'POST',headers:{...headers,...extra,'x-part-mode':mode},body,redirect:'error',signal:AbortSignal.timeout(120000)});
  console.log('transfer',mode,response.status,Math.round(performance.now()-started));
  if(!response.ok){
   await response.body?.cancel();
   throw response;
  }
  return response.json();
 };
 let session;
 try{
  const {target,uploadId}=await call('start');
  session={'x-target':target,'x-upload-id':uploadId};
  const size=5242880,parts=[];
  let pos=0;
  async function lane(){
   while(pos<bytes.length){
    const offset=pos;pos+=size;
    const i=offset/size;
    for(let n=0;;n++){
     try{
      parts[i]=await call('part',bytes.subarray(offset,offset+size),{...session,'x-number':String(i+1)});
      break;
     }catch(e){if(n||e.status<500)throw e}
    }
   }
  }
  const results=await Promise.allSettled(Array.from({length:4},lane));
  for(const r of results)if(r.status==='rejected')throw r.reason;
  return Response.json(await call('finish',JSON.stringify(parts),session));
 }catch(e){
  if(session)await call('abort',undefined,session).catch(()=>{});
  return Response.json({message:'Multipart transfer failed'},{status:e.status===409?409:502});
 }
}
const server=createServer({key:readFileSync(dir+'/key'),cert:readFileSync(dir+'/cert')},async(req,res)=>{
 try{
  if('https://'+req.headers.host!==origin||req.headers.origin&&req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site')throw Error();
  const url=new URL(req.url,origin);
  if(url.origin!==origin)throw Error();
  res.setHeader('cache-control','no-store');
  res.setHeader('content-security-policy',"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' wss://127.0.0.1:* blob: data:; frame-ancestors 'none'; form-action 'self'");
  if(url.pathname==='/lab-channel.js'){
   res.setHeader('content-type','text/javascript');return res.end(readFileSync(new URL('lab-channel.js',import.meta.url)));
  }
  if(!(identity&&/^\/(auth\/v1\/|lab\/grant$|v1\/praise\/)/.test(url.pathname))&&!/^\/(rest\/v1\/|storage\/v1\/|events$|ready$)/.test(url.pathname))return staticAsset(url.pathname,res,!replica);
  const chunks=[];let n=0;
  for await(const chunk of req){n+=chunk.length;if(n>54000000)throw Error();chunks.push(chunk)}
  const headers={'x-lab-key':key};
  if(identity&&req.headers.authorization)headers.authorization=req.headers.authorization;
  for(const h of ['content-type','accept','apikey','x-stream','x-upsert','x-topic','x-lab-mode','range'])if(req.headers[h])headers[h]=req.headers[h];
  if(!replica&&headers['x-lab-mode']==='commit')headers['x-project']=origin;
  let body=n?Buffer.concat(chunks):undefined;
  const media=url.pathname.startsWith('/storage/v1/object/')&&(url.pathname.endsWith('.mp4')||
    req.method==='DELETE'&&JSON.parse(body).prefixes?.[0]?.endsWith('.mp4'));
  if(media&&req.method==='POST'){
   const parse=performance.now();
   const form=await new Response(body,{headers}).formData();
   const file=form.get('');
   if(!file||file.type!=='video/mp4'||file.size>52428800||await file.slice(4,8).text()!=='ftyp')throw Error();
   body=new Uint8Array(await file.arrayBuffer());headers['content-type']=file.type;
   console.log('multipart parse ms',Math.round(performance.now()-parse));
  }
  const send=media&&sim?sim.dispatchFetch.bind(sim):fetch;
  const r=media&&!replica&&req.method==='POST'&&body.length>10485760
   ? await parallelUpload(send,base+url.pathname,headers,body)
   : await sendLabRequest(send,base+url.pathname+url.search,{method:req.method,headers,body,redirect:'error',signal:AbortSignal.timeout(media?120000:20000)});
  for(const h of ['content-type','content-range','accept-ranges','etag','server-timing','x-published'])if(r.headers.has(h))res.setHeader(h,r.headers.get(h));
  res.statusCode=r.status;
  if(r.headers.has('retry-after'))res.setHeader('retry-after',r.headers.get('retry-after'));
  if(r.headers.get('x-mindex-d1')==='daily-limit'){
   for(const h of ['x-mindex-d1','retry-after','cache-control'])res.setHeader(h,r.headers.get(h));
  }
  if(media&&r.headers.has('content-length'))res.setHeader('content-length',r.headers.get('content-length'));
  if(!r.body)return res.end();
  const {Readable}=await import('node:stream');
  const source=Readable.from(r.body);
  source.on('error',()=>res.destroy());res.on('close',()=>source.destroy());source.pipe(res);
 }catch(error){
  if(res.headersSent)return res.destroy();
  res.writeHead(error.name==='TimeoutError'?504:error instanceof TypeError?502:404);res.end();
 }
});
const sockets=new WebSocketServer({noServer:true,maxPayload:16384});
server.on('upgrade',(req,socket,head)=>{
 const url=new URL(req.url,origin);
 if(replica||url.origin!==origin||req.headers.origin!==origin||'https://'+req.headers.host!==origin||url.pathname!=='/events')return socket.destroy();
 const params=url.searchParams;
 const id=params.get('id'),topic=params.get('topic');
 if(!/^[a-f0-9-]{36}$/.test(id)||!/^[a-z0-9.:-]{1,128}$/.test(topic))return socket.destroy();
 const path=params.has('after')?'?after='+encodeURIComponent(params.get('after')):'';
 const remote=new WebSocket(base.replace('http:','ws:')+'/events'+path,{headers:{'x-lab-key':key,apikey:'mindex-local-adapter','x-stream':id,'x-topic':topic},handshakeTimeout:8000});
 remote.on('error',e=>{console.warn('remote',e.message.slice(0,80));socket.destroy()});
 socket.on('close',()=>remote.terminate());
 remote.on('open',()=>sockets.handleUpgrade(req,socket,head,local=>{
  remote.on('message',m=>local.send(m.toString()));
  remote.on('close',()=>local.close());
  local.on('error',()=>remote.terminate());
  local.on('message',()=>local.close(1008));
 }));
});
server.listen(0,'127.0.0.1',()=>{origin='https://127.0.0.1:'+server.address().port;console.log(origin)});
