// Private service binding only. Each topic has one ordered fan-out point.
import {DurableObject} from 'cloudflare:workers';
export class Room extends DurableObject{
 async fetch(req){
  const topic=req.headers.get('x-topic'),id=req.headers.get('x-stream');
  if(req.method==='POST'){
   const payload=await req.text();
   const row=await this.env.APP.prepare('INSERT INTO lab_events(origin,payload) VALUES(?,?) RETURNING n').bind(id,payload).first();
   const frame=JSON.stringify({n:row.n,message:JSON.parse(payload)});
   for(const peer of this.ctx.getWebSockets()){
    if(peer.deserializeAttachment()?.id!==id)try{peer.send(frame)}catch{peer.close(1011,'retry')}
   }
   return Response.json({ok:true});
  }
  if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response(null,{status:400});
  const after=new URL(req.url).searchParams.get('after');
  const [client,server]=Object.values(new WebSocketPair());
  await this.ctx.blockConcurrencyWhile(async()=>{
   const top=(await this.env.APP.prepare('SELECT COALESCE(MAX(n),0) AS n FROM lab_events').first()).n;
   this.ctx.acceptWebSocket(server);
   server.serializeAttachment({id});
   if(after!==null){
    const {results}=await this.env.APP.prepare('SELECT n,payload FROM lab_events WHERE n>? AND n<=? AND origin<>? AND json_extract(payload,\'$.topic\')=? ORDER BY n LIMIT 101').bind(Number(after),top,id,topic).all();
    if(results.length>100)server.send(JSON.stringify({resync:true}));
    else for(const row of results)server.send(JSON.stringify({n:row.n,message:JSON.parse(row.payload)}));
   }
   server.send(JSON.stringify({ready:true,n:top}));
  });
  return new Response(null,{status:101,webSocket:client});
 }
 webSocketMessage(ws){ws.close(1008,'read only')}
 webSocketClose(ws,code){ws.close(code===1000?1000:1001)}
}
export default {fetch(req,env){
 const topic=req.headers.get('x-topic');
 if(!topic||!req.headers.get('x-stream'))return new Response(null,{status:403});
 return env.ROOM.get(env.ROOM.idFromName(topic)).fetch(req);
}};
