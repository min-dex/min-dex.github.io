// Same-origin RPC only. Keep the original project namespace across a backend change.
export function deviceFetch(project,send=fetch){
 const key='mindex.server.identity:'+project;
 return async(input,init)=>{
  const r=new Request(input,init),url=new URL(r.url);
  if(url.origin!==location.origin||!url.pathname.startsWith('/rest/v1/rpc/')||r.method!=='POST'||
   (url.protocol!=='https:'&&url.hostname!=='127.0.0.1'))throw Error('UNTRUSTED_DEVICE_ENDPOINT');
  const token=localStorage.getItem(key);
  const known=/^[0-9a-f]{64}$/.test(token||'');
  if(!known&&url.pathname.startsWith('/rest/v1/rpc/mindex_'))throw Error('DEVICE_REQUIRED');
  const headers=new Headers(r.headers);
  headers.delete('x-mindex-device');
  if(known)headers.set('x-mindex-device',token);
  headers.delete('authorization');headers.delete('apikey');
  return send(new Request(r,{headers,redirect:'error',cache:'no-store',credentials:'omit'}));
 };
}
