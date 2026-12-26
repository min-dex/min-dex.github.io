// Short-lived lab transport. No timer is loaded by the regular application.
// A confirmed commit can publish inside the worker. The app still publishes
// locally. Retain the HTTP notification fallback if the relay did not acknowledge.
let bulletinStream;
const publishReceipts=new Map(),sendRequest=window.fetch.bind(window);
window.fetch=async(input,options)=>{
 const url=new URL(input?.url||input,location.href);
 const stream=bulletinStream;
 if(!stream||url.origin!==location.origin||url.pathname!=='/rest/v1/mindex_bulletins'||options?.method!=='PATCH')return sendRequest(input,options);
 const headers=new Headers(options.headers);
 headers.set('x-stream',stream);
 headers.set('x-lab-mode','commit');
 const result=await sendRequest(input,{...options,headers});
 const sid=result.headers.get('x-published');
 if(result.ok&&sid){
  const ticket={stream};
  publishReceipts.set(sid,ticket);
  setTimeout(()=>{if(publishReceipts.get(sid)===ticket)publishReceipts.delete(sid)},1500);
 }
 return result;
};
window.MindexLabChannel=topic=>{
 if(!/^(mindex\.department\.assignees\.v1|mindex-app-settings-v1|mindex-draft-handoff:[a-f0-9]{64})$/.test(topic))throw Error('Unsupported test channel');
 const listeners=new Map(),id=crypto.randomUUID();
 const socketMode=new URLSearchParams(location.search).get('transport')!=='poll';
 if(socketMode&&topic==='mindex.department.assignees.v1')bulletinStream=id;
 let socket,attempt=0;
 const headers={'x-lab-mode':socketMode?'socket':'poll',apikey:'mindex-local-adapter','x-stream':id,'x-topic':topic};
 let cursor,closed=false,connected=false,timer;
 async function exchange(path,options){
  const r=await fetch(path,{headers,...options});
  if(!r.ok)throw Error('Lab channel failed '+r.status);
  return r.json();
 }
 async function poll(status){
  try{
   if(cursor===undefined)cursor=(await exchange('/ready')).n;
   const data=await exchange('/events?after='+cursor);
   if(closed)return;
   if(!connected){connected=true;status('SUBSCRIBED')}
   for(const m of data.messages)listeners.get(m.event)?.({payload:m.payload});
   cursor=data.n;
  }catch{connected=false;status('CHANNEL_ERROR')}
  if(!closed)timer=setTimeout(()=>poll(status),connected?350:1500);
 }
 function open(status){
  if(closed)return;
  const params=new URLSearchParams({id,topic});
  if(cursor!==undefined)params.set('after',cursor);
  const ws=socket=new WebSocket('wss://'+location.host+'/events?'+params);
  const timeout=setTimeout(()=>ws.close(),10000);
  ws.onmessage=e=>{
   if(socket!==ws||closed)return;
   const frame=JSON.parse(e.data);
   if(frame.resync){status('CHANNEL_ERROR');return}
   if(frame.ready){
    clearTimeout(timeout);attempt=0;cursor=frame.n;connected=true;status('SUBSCRIBED');return;
   }
   if(frame.n>cursor||cursor===undefined){
    cursor=frame.n;
    listeners.get(frame.message.event)?.({payload:frame.message.payload});
   }
  };
  ws.onclose=()=>{
   clearTimeout(timeout);
   if(closed||socket!==ws)return;
   connected=false;status('CHANNEL_ERROR');
   timer=setTimeout(()=>open(status),Math.min(8000,250*2**attempt++));
  };
 }
 const channel={
  get ready(){return connected},
  disconnectForTest(){socket?.close()},
  on(_,filter,fn){listeners.set(filter.event,fn);return channel},
  subscribe(status=()=>{}){if(socketMode)open(status);else void poll(status);return channel},
  async send(message){
   const m=message.payload;
   if(message.event==='content-committed'&&m.kind==='bulletin'&&publishReceipts.get(m.recordId)?.stream===id){
    publishReceipts.delete(m.recordId);return 'ok';
   }
   await exchange('/events',{method:'POST',body:JSON.stringify(message)});return 'ok'},
  async unsubscribe(){if(bulletinStream===id)bulletinStream=null;closed=true;socket?.close();clearTimeout(timer);return 'ok'}
 };
 window.addEventListener('pagehide',channel.unsubscribe,{once:true});
 return channel;
};
