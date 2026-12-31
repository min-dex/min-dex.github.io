import {edgeOrigin,transport} from './mindex.edge-client.mjs';
// Explicit D1 mode only. Keep the original project namespace across a backend change.
export function deviceFetch(project,send=fetch){
 const key='mindex.server.identity:'+project;
 return async(input,init)=>{
  const original=init?.body instanceof FormData?init.body.get(''):init?.body;
  const direct=globalThis.MINDEX_BACKEND==='d1'&&original instanceof Blob&&original.size>52428800&&init?.method?.toUpperCase()==='POST'&&new URL(input.url||input,edgeOrigin()).pathname.startsWith('/storage/v1/object/mindex-worship-media/');
  const r=new Request(input,direct?{...init,body:null}:init),url=new URL(r.url);
  const edge=globalThis.MINDEX_BACKEND==='d1';
  const media=edge&&url.pathname.startsWith('/storage/v1/object/mindex-worship-media');
  if(url.origin!==(edge?edgeOrigin():location.origin)||(!media&&!url.pathname.startsWith('/rest/v1/'))||!['GET','HEAD','POST','PATCH','DELETE'].includes(r.method)||
   (url.protocol!=='https:'&&url.hostname!=='127.0.0.1'))throw Error('UNTRUSTED_DEVICE_ENDPOINT');
  let token=localStorage.getItem(key);
  // Pairing reads happen before the connection is stored on this device.
  let shared=/^\/rest\/v1\/rpc\/mindex_(?:remote_|monitor_)/.test(url.pathname);
  if(shared)token=null;
  if(/^\/rest\/v1\/rpc\/mindex_(handoff_read|state_(read|write|read_delta|read_page))_v1$/.test(url.pathname)){
   const args=await r.clone().json();
   shared=args.p_scope==='shared'&&url.pathname.includes('/mindex_state_');
   if(shared)token=null;
   if(args.p_scope==='device'&&(url.pathname.endsWith('/mindex_handoff_read_v1')||
       args.p_key?.startsWith('mindex.handoff.draft.v1:')))token=args.p_token;
  }
  const known=/^[0-9a-f]{64}$/.test(token||'');
  if(!shared&&!known&&url.pathname.startsWith('/rest/v1/rpc/mindex_'))throw Error('DEVICE_REQUIRED');
  const headers=new Headers(r.headers);
  headers.delete('x-mindex-device');
  if(!media&&known&&['POST','PATCH','DELETE'].includes(r.method))headers.set('x-mindex-device',token);
  if(['POST','PATCH','DELETE'].includes(r.method))headers.set('x-mindex-write','1');
  headers.delete('authorization');headers.delete('apikey');
  if(media&&r.method==='POST'){
   const file=direct?original:headers.get('content-type')?.startsWith('multipart/form-data')?(await r.formData()).get(''):await r.blob();
   if(file instanceof Blob&&file.size>52428800&&headers.get('x-upsert')!=='true')return uploadLargeVideo(url,file,r.signal);
   if(!(file instanceof Blob)||!file.size||file.size>52428800)throw Error('MEDIA_SIZE');
   headers.set('content-type',file.type.split(';')[0]||'application/octet-stream');
   const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
   headers.set('x-mindex-sha256',Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''));
   return transport(new Request(url,{method:'POST',body:file,headers,redirect:'error',credentials:'omit',signal:r.signal}));
  }
  return (edge?transport:send)(new Request(r,{headers,redirect:'error',cache:'no-store',credentials:'omit'}));
 };
}

// Keep each desktop IPC message and HTTP body below the transport limit.
async function uploadLargeVideo(url,file,signal){
 const chunk=8*1024*1024;
 if(file.type!=='video/mp4'||file.size>500*1024*1024||await file.slice(4,8).text()!=='ftyp')throw Error('MEDIA_SIZE_OR_FORMAT');
 const {sha256}=await import('./mindex.sha256.mjs');
 const full=sha256.create();
 const target=new URL(url);
 target.searchParams.set('videoBytes',String(file.size));
 const post=(step,body,headers={})=>{
  target.searchParams.set('videoStep',step);
  return transport(new Request(target,{method:'POST',body,headers:{'x-mindex-write':'1',...headers},
   redirect:'error',credentials:'omit',signal:step==='abort'?undefined:signal}));
 };
 const start=await post('start','');
 if(!start.ok)return start;
 const {uploadId}=await start.json();
 if(!uploadId)throw Error('MEDIA_UPLOAD_ID');
 target.searchParams.set('videoUpload',uploadId);
 const parts=[];
 let complete=false;
 try{
  for(let offset=0;offset<file.size;offset+=chunk){
   const data=file.slice(offset,offset+chunk,'video/mp4');
   const buffer=new Uint8Array(await data.arrayBuffer());
   full.update(buffer);
   const digest=await crypto.subtle.digest('SHA-256',buffer);
   const headers={'x-mindex-sha256':Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')};
   const step=String(parts.length+1);
   let response;
   for(let attempt=0;attempt<3;attempt++){
    try{
     response=await post(step,data,headers);
     if(response.status<500||attempt===2)break;
    }catch(error){if(signal.aborted||attempt===2)throw error}
    await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
   }
   if(!response.ok)return response;
   parts.push(await response.json());
  }
  const result=await post('complete',JSON.stringify(parts),{'content-type':'application/json','x-mindex-sha256':Array.from(full.digest(),b=>b.toString(16).padStart(2,'0')).join('')});
  complete=result.ok;
  return result;
 }finally{
  if(!complete)await post('abort','').catch(()=>{});
 }
}
