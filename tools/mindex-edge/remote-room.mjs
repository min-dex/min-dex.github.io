// Private service binding. No public route or test PIN fallback.
import {DurableObject} from 'cloudflare:workers';
import {createHash,timingSafeEqual} from 'node:crypto';
export {Notices} from './notices.mjs';
import {apply,monitor} from './remote-state.mjs';
const digest=v=>createHash('sha256').update(v).digest();
const deny=()=>new Response(null,{status:403});
const empty=()=>({sessions:[],outputs:[],reserved:[],failures:0});
function active(state,topic,now){
 return state.outputs.some(o=>o.seen>now-10000&&[...o.links,o.guest].some(l=>
  l&&l.end>now&&topic==='mindex-remote-v3:'+digest('mindex-remote-topic-v3:'+l.secret).toString('hex')));
}
export class RemoteRoom extends DurableObject{
 async fetch(req){
  const path=new URL(req.url).pathname;
  const pin=this.env.REMOTE_ADMIN_PIN;
  if(typeof pin!=='string'||!/^\d{4}$/.test(pin))return deny();
  if(path==='/socket'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
   if(this.ctx.getWebSockets().length>=256)return deny();
   const [client,server]=Object.values(new WebSocketPair());
   this.ctx.acceptWebSocket(server);
   server.serializeAttachment({deadline:Date.now()+5000});
   if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+5000);
   return new Response(null,{status:101,webSocket:client});
  }
  const method=/^\/rest\/v1\/rpc\/mindex_remote_(admin_login|admin|entry|output|outputs|guest)$/.exec(path)?.[1];
  const presence=/^\/rest\/v1\/rpc\/mindex_monitor_(presence|ping|register)$/.exec(path)?.[1];
  if((!method&&!presence)||req.method!=='POST')return deny();
  const text=await req.text();
  if(text.length>8192)return deny();
  let p;try{p=JSON.parse(text)}catch{return deny()}
  if(!p||typeof p!=='object'||Array.isArray(p))return deny();
  return this.ctx.blockConcurrencyWhile(async()=>{
   const state=await this.ctx.storage.get('directory')||empty();
   const now=Date.now();
   const before=JSON.stringify(state);
   const result=presence?monitor(state,presence,p,now):apply(state,method,p,now,v=>timingSafeEqual(digest(v),digest(pin)));
   if(before!==JSON.stringify(state))await this.ctx.storage.put('directory',state);
   this.trim(state,now);
   return Response.json(result,{headers:{'Cache-Control':'no-store'}});
  });
 }
 trim(state,now){
  for(const ws of this.ctx.getWebSockets()){
   const a=ws.deserializeAttachment();
   if(a.topic?!active(state,a.topic,now):a.deadline<=now)ws.close(1008,'expired');
  }
 }
 async alarm(){
  this.trim(await this.ctx.storage.get('directory')||empty(),Date.now());
  if(this.ctx.getWebSockets().length)await this.ctx.storage.setAlarm(Date.now()+5000);
 }
 async webSocketMessage(ws,raw){
  if(typeof raw!=='string'||raw.length>32000)return ws.close(1008,'invalid');
  let m;try{m=JSON.parse(raw)}catch{return ws.close(1008,'invalid')}
  const a=ws.deserializeAttachment(),now=Date.now();
  const topic=a.topic||m?.topic;
  if(typeof topic!=='string'||!/^mindex-remote-v3:[0-9a-f]{64}$/.test(topic)||
    !active(await this.ctx.storage.get('directory')||empty(),topic,now))return ws.close(1008,'expired');
  if(!a.topic){
   if(now>=a.deadline)return ws.close(1008,'expired');
   ws.serializeAttachment({topic,at:now,count:0});
   return ws.send('{"ready":true}');
  }
  if(now-a.at>=1000){a.at=now;a.count=0}
  const b=m?.payload?.box;
  if(++a.count>40||!Number.isSafeInteger(m?.id)||!['pair','session'].includes(m?.payload?.mode)||
     typeof b?.iv!=='string'||b.iv.length!==16||typeof b.data!=='string'||b.data.length>30000)return ws.close(1008,'invalid');
  ws.serializeAttachment(a);
  const frame=JSON.stringify({payload:{mode:m.payload.mode,box:{iv:b.iv,data:b.data}}});
  for(const peer of this.ctx.getWebSockets())if(peer!==ws&&peer.deserializeAttachment().topic===topic){
   try{peer.send(frame)}catch{peer.close(1011,'retry')}
  }
  ws.send(JSON.stringify({ack:m.id}));
 }
 webSocketClose(ws){ws.close(1000)}
}
export default {fetch(req,env){
 if(new URL(req.url).pathname==='/notices')return env.NOTICES.get(env.NOTICES.idFromName('mindex-notices')).fetch(req);
 return env.REMOTE.get(env.REMOTE.idFromName('mindex-remote-v3')).fetch(req);
}};
