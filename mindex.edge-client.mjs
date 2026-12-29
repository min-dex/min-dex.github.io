export function edgeOrigin(){
 if(location.hostname==='127.0.0.1')return location.origin;
 if(location.origin==='https://min-dex.github.io'||(location.protocol==='file:'&&window.mindexElectron?.edgeRequest))
  return 'https://mindex-gateway.mindex-b69.workers.dev';
 throw Error('D1_GATEWAY_REQUIRED');
}
export async function transport(request){
 if(new URL(request.url).origin!==edgeOrigin())throw Error('EDGE_ROUTE_DENIED');
 if(location.protocol!=='file:')return fetch(request);
 const result=await window.mindexElectron.edgeRequest({url:request.url,method:request.method,
  headers:Object.fromEntries(request.headers),body:request.body?new Uint8Array(await request.arrayBuffer()):null});
 return new Response(result.body,{status:result.status,headers:result.headers});
}
// Implements the channel subset consumed by mindex.remote-session.mjs.
// Never put the room capability in a URL or retry an unacknowledged command.
export function remoteClient(connect=path=>new WebSocket(edgeOrigin().replace(/^http/,'ws')+path)){
 return {
  removeChannel:channel=>channel.unsubscribe(),
  channel(topic){
   const notices=topic==='mindex.department.assignees.v1'||topic==='mindex-app-settings-v1'||/^mindex-draft-handoff:[a-f0-9]{64}$/.test(topic);
   if(!notices&&!/^mindex-remote-v3:[0-9a-f]{64}$/.test(topic))throw Error('Invalid Remote topic');
   const listeners=new Map();
   let socket,status,ready=false,ended=false,id=0,cancelled=false,retry,attempt=0,generation=0;
   const pending=new Map();
   function stop(notify){
    if(ended)return;
    ended=true;ready=false;
    for(const done of [...pending.values()])done('error');
    socket?.close(1000);
    if(notify)status('CHANNEL_ERROR');
    if(notify&&notices&&!cancelled)retry=setTimeout(()=>channel.subscribe(status),Math.min(10000,500*2**attempt++));
   }
   const channel={
    on(kind,{event},cb){
     if(kind!=='broadcast'||(!notices&&event!=='packet'))throw Error('Invalid Remote event');
     listeners.set(event,cb);return this;
    },
    subscribe(cb=()=>{}){
     if(cancelled)return this;
     ended=false;socket=null;
     const gen=++generation;
     status=cb;
     const timer=setTimeout(()=>{if(gen===generation)stop(true)},5000);
     Promise.resolve().then(()=>connect(notices?'/notices':'/socket')).then(ws=>{
      if(ended||gen!==generation){ws.close();return}
      socket=ws;
      ws.addEventListener('message',e=>{
       if(ended||gen!==generation)return;
       let msg;try{msg=JSON.parse(e.data)}catch{return stop(true)}
       if(msg.ready&&!ready){clearTimeout(timer);ready=true;
        if(attempt)listeners.get('changed')?.({payload:{}});
        attempt=0;cb('SUBSCRIBED')}
       else if(msg.ack)pending.get(msg.ack)?.('ok');
       else if(ready&&msg.payload)listeners.get(notices?msg.event:'packet')?.({payload:msg.payload});
      });
      const fail=()=>{clearTimeout(timer);if(gen===generation)stop(true)};
      ws.addEventListener('error',fail);
      ws.addEventListener('close',fail);
      const join=()=>ws.send(JSON.stringify({topic}));
      if(ws.readyState===1)join();else ws.addEventListener('open',join,{once:true});
     }).catch(()=>{clearTimeout(timer);if(gen===generation)stop(true)});
     return this;
    },
    unsubscribe(){cancelled=true;clearTimeout(retry);stop(false);return 'ok'},
    async send({type,event,payload}){
     if(!ready||type!=='broadcast'||(!notices&&event!=='packet'))return 'error';
     const seq=++id;
     return new Promise(resolve=>{
      const timer=setTimeout(()=>pending.get(seq)?.('timed out'),2000);
      pending.set(seq,result=>{clearTimeout(timer);pending.delete(seq);resolve(result)});
      try{socket.send(JSON.stringify({id:seq,event,payload}))}catch{stop(true)}
     });
    }
   };
   return channel;
  }
 };
}
