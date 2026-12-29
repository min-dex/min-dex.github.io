// Invalidation hints only. Reconcile from the authoritative API on subscription.
import {DurableObject} from 'cloudflare:workers';
const main='mindex.department.assignees.v1';
const allowed=t=>t===main||t==='mindex-app-settings-v1'||/^mindex-draft-handoff:[a-f0-9]{64}$/.test(t);
const str=s=>typeof s==='string'&&s.length>0&&s.length<=256;
function clean(topic,event,p){
 if(topic!==main)return event==='changed'?{}:null;
 if(!str(p?.id)||!str(p.project))return null;
 const base={id:p.id,project:p.project};
 if(event==='worship-committed'&&str(p.serviceId))return {...base,serviceId:p.serviceId};
 if(event==='content-committed'&&str(p.kind)&&str(p.recordId))return {...base,kind:p.kind,recordId:p.recordId};
 if(event==='committed'&&str(p.calendarId)&&Array.isArray(p.serviceIds)&&p.serviceIds.length<=100&&p.serviceIds.every(str))
  return {...base,calendarId:p.calendarId,serviceIds:p.serviceIds,calendarOnly:p.calendarOnly===true};
 return null;
}
export class Notices extends DurableObject{
 async fetch(req){
  if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket'||this.ctx.getWebSockets().length>=256)return new Response(null,{status:403});
  const [client,server]=Object.values(new WebSocketPair());
  this.ctx.acceptWebSocket(server);
  server.serializeAttachment({at:Date.now(),count:0});
  if(!await this.ctx.storage.getAlarm())await this.ctx.storage.setAlarm(Date.now()+10000);
  return new Response(null,{status:101,webSocket:client});
 }
 async alarm(){
  let waiting=false;
  for(const ws of this.ctx.getWebSockets()){
   const a=ws.deserializeAttachment();
   if(!a.topic){if(Date.now()-a.at>=10000)ws.close(1008,'expired');else waiting=true}
  }
  if(waiting)await this.ctx.storage.setAlarm(Date.now()+10000);
 }
 webSocketMessage(ws,raw){
  if(typeof raw!=='string'||raw.length>8192)return ws.close(1008,'invalid');
  let m;try{m=JSON.parse(raw)}catch{return ws.close(1008,'invalid')}
  const a=ws.deserializeAttachment();
  if(!a.topic){
   if(typeof m?.topic!=='string'||!allowed(m.topic))return ws.close(1008,'invalid');
   ws.serializeAttachment({...a,topic:m.topic});
   return ws.send('{"ready":true}');
  }
  if(Date.now()-a.at>=1000){a.at=Date.now();a.count=0}
  const payload=clean(a.topic,m?.event,m?.payload);
  if(!payload||++a.count>40||!Number.isSafeInteger(m.id))return ws.close(1008,'invalid');
  ws.serializeAttachment(a);
  const frame=JSON.stringify({event:m.event,payload});
  for(const peer of this.ctx.getWebSockets())if(peer!==ws&&peer.deserializeAttachment().topic===a.topic){
   try{peer.send(frame)}catch{peer.close(1011,'retry')}
  }
  ws.send(JSON.stringify({ack:m.id}));
 }
 webSocketClose(ws){ws.close(1000)}
}
