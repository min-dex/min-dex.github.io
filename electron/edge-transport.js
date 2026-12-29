// Only the packaged controller and presenter can reach the pinned service.
// Keep file origins out of the server CORS allowlist.
const endpoint='https://mindex-gateway.mindex-b69.workers.dev';
const origin='https://min-dex.github.io';
const socketOrigin=endpoint.replace('https:', 'wss:');
const allowedHeaders=new Set(['accept','content-type','prefer','range','x-mindex-device','x-mindex-write','x-upsert','cache-control','x-mindex-sha256']);
function trusted(frame,contents,windows,index){
 return !!frame&&!!contents&&windows.some(w=>w&&!w.isDestroyed()&&w.webContents===contents)
  &&contents.mainFrame===frame&&frame.url.split(/[?#]/)[0]===index;
}
async function request(input,send=fetch){
 const {url,method,headers,body}=input;
 const u=new URL(url);
 if(u.origin!==endpoint||u.username||u.password||u.hash||
    !(/^\/rest\/v1\/(rpc\/)?[a-z0-9_]+$/.test(u.pathname)||u.pathname.startsWith('/storage/v1/object/mindex-worship-media/'))||
    !['GET','HEAD','POST','PATCH','DELETE'].includes(method))throw Error('EDGE_ROUTE_DENIED');
 const h=new Headers({origin});
 for(const [name,value] of new Headers(headers))if(allowedHeaders.has(name))h.set(name,value);
 if(body!=null&&(!(body instanceof Uint8Array)||body.byteLength>52*1024*1024))throw Error('INVALID_BODY');
 const res=await send(url,{method,body,headers:h,redirect:'error',credentials:'omit',signal:AbortSignal.timeout(90000)});
 const out={};
 for(const k of ['content-type','content-range','retry-after','x-mindex-d1'])if(res.headers.has(k))out[k]=res.headers.get(k);
 return {status:res.status,headers:out,body:res.body?new Uint8Array(await res.arrayBuffer()):null};
}
function install({ipcMain,session,windows,index}){
 ipcMain.handle('mindex:edge-request',(e,input)=>{
  if(!trusted(e.senderFrame,e.sender,windows(),index()))throw Error('EDGE_FRAME_DENIED');
  return request(input);
 });
 session.webRequest.onBeforeSendHeaders({urls:[socketOrigin+'/*']},(d,done)=>{
  if(![socketOrigin+'/socket',socketOrigin+'/notices'].includes(d.url)||
     !trusted(d.frame,d.webContents,windows(),index()))return done({cancel:true});
  const headers=d.requestHeaders;
  for(const k of Object.keys(headers))if(['origin','cookie','authorization'].includes(k.toLowerCase()))delete headers[k];
  headers.Origin=origin;
  done({requestHeaders:headers});
 });
}
module.exports={install,request,trusted,endpoint};
