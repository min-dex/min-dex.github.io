// Same-origin REST only. Keep the original project namespace across a backend change.
export function deviceFetch(project,send=fetch){
 const key='mindex.server.identity:'+project;
 return async(input,init)=>{
  const r=new Request(input,init),url=new URL(r.url);
  if(url.origin!==location.origin||!url.pathname.startsWith('/rest/v1/')||!['GET','HEAD','POST','PATCH','DELETE'].includes(r.method)||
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
  if(known&&['POST','PATCH','DELETE'].includes(r.method))headers.set('x-mindex-device',token);
  if(['POST','PATCH','DELETE'].includes(r.method))headers.set('x-mindex-write','1');
  headers.delete('authorization');headers.delete('apikey');
  return send(new Request(r,{headers,redirect:'error',cache:'no-store',credentials:'omit'}));
 };
}
