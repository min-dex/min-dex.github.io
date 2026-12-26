import {remote} from './lab-remote.mjs';
import {video} from './lab-video.mjs';
// Wrangler remote preview ONLY. LAB_KEY is ephemeral, never supplied to a browser.
import bridge from './bridge.mjs';
import {api} from './api.mjs';
const json=(v,status=200)=>Response.json(v,{status});
const deny=(status=403)=>json({error:'denied',message:'denied'},status);
const base='/storage/v1/object/',bucket='mindex-worship-media';
const validPath=p=>/^backgrounds\/[a-f0-9-]{36}\/[A-Za-z0-9_-]+\.png$/.test(p)||/^services\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/\d+-[a-zA-Z0-9_-]+\.(wav|webm)$/.test(p);
async function storage(req,url,db){
 const path=url.pathname.slice(base.length);
 if(req.method==='GET'&&path.startsWith('public/'+bucket+'/')){
  const key=path.slice(8+bucket.length);
  if(!validPath(key))return deny();
  const row=await db.prepare('SELECT mime,data FROM lab_media WHERE path=?').bind(key).first();
  return row?new Response(new Uint8Array(row.data),{headers:{'content-type':row.mime,'cache-control':'no-store','x-content-type-options':'nosniff'}}):deny(404);
 }
 if(req.method==='DELETE'&&path===bucket){
  const {prefixes}=await req.json();
  if(!Array.isArray(prefixes)||!prefixes.length||prefixes.length>10||!prefixes.every(validPath))return deny();
  await db.batch(prefixes.map(k=>db.prepare('DELETE FROM lab_media WHERE path=?').bind(k)));
  return json(prefixes.map(name=>({name})));
 }
 const key=path.slice(bucket.length+1);
 if(!['POST','PUT'].includes(req.method)||!path.startsWith(bucket+'/')||!validPath(key))return deny();
 // Supabase Storage JS sends the file in a multipart field named "".
 // Workers rejects that field. Rename only its header, preserving file bytes.
 const type=req.headers.get('content-type')||'';
 const boundary=type.match(/^multipart\/form-data;\s*boundary="?([^";]+)"?$/i)?.[1];
 if(!boundary||Number(req.headers.get('content-length'))>530000)return deny(415);
 const bytesIn=new Uint8Array(await req.arrayBuffer());
 if(bytesIn.length>530000)return deny(413);
 const head=new TextDecoder('latin1').decode(bytesIn.subarray(0,4096));
 const marker='--'+boundary+'\r\nContent-Disposition: form-data; name="';
 const at=head.indexOf(marker+'"; filename=');
 const offset=at+marker.length;
 const form=at<0?bytesIn:new Blob([bytesIn.subarray(0,offset),'file',bytesIn.subarray(offset)]);
 let data;
 try{data=await new Response(form,{headers:{'content-type':type}}).formData()}catch{return deny(415)}
 const file=data.get('file');
 if(!file||file.size>524288)return deny(415);
 const bytes=await file.arrayBuffer();
 const sig=new Uint8Array(bytes,0,Math.min(12,bytes.byteLength));
 const mime=file.type.split(';')[0];
 const valid=(key.endsWith('.png')&&mime==='image/png'&&sig.slice(0,8).join(',')==='137,80,78,71,13,10,26,10')
  ||(key.endsWith('.wav')&&mime==='audio/wav'&&String.fromCharCode(...sig).match(/^RIFF[\s\S]{4}WAVE$/))
  ||(key.endsWith('.webm')&&mime==='video/webm'&&sig.slice(0,4).join(',')==='26,69,223,163');
 if(!valid)return deny(415);
 const update=req.method==='PUT'||req.headers.get('x-upsert')==='true';
 const result=await db.prepare('INSERT INTO lab_media(path,mime,data) VALUES(?,?,?) ON CONFLICT(path) DO '+(update?'UPDATE SET data=excluded.data,mime=excluded.mime':'NOTHING')).bind(key,file.type,bytes).run();
 return result.meta.changes?json({Key:bucket+'/'+key,Id:key}):deny(409);
}
export default {async fetch(req,env){
 if(!env.LAB_KEY||req.headers.get('x-lab-key')!==env.LAB_KEY)return deny(401);
 const url=new URL(req.url),db=env.APP;
 if(url.pathname.startsWith(base)&&url.pathname.endsWith('.mp4'))return video(req,env);
 if(url.pathname==='/ready')return json(await db.prepare('SELECT COUNT(*) AS n FROM lab_events').first());
 if(req.method==='GET'&&url.pathname.startsWith(base+'public/'))return storage(req,url,db);
 if(req.headers.get('apikey')!=='mindex-local-adapter')return deny(401);
 const command=url.pathname.match(/^\/rest\/v1\/rpc\/mindex_remote_(admin_login|admin|output|outputs|entry|guest)$/);
 if(command)return remote(req,env,command[1]);
 if(req.method==='DELETE'&&url.pathname.startsWith(base)&&(await req.clone().json()).prefixes?.[0]?.endsWith('.mp4'))return video(req,env);
 if(url.pathname.startsWith(base))return storage(req,url,db);
 if(url.pathname==='/events'){
  const id=req.headers.get('x-stream');
  if(!/^[a-f0-9-]{36}$/.test(id))return deny();
  const topic=req.headers.get('x-topic');
  if(!/^(mindex\.department\.assignees\.v1|mindex-app-settings-v1|mindex-draft-handoff:[a-f0-9]{64})$/.test(topic))return deny();
  if(req.headers.get('Upgrade')?.toLowerCase()==='websocket'){
   if(!/^\d*$/.test(url.searchParams.get('after')||''))return deny();
   return env.RELAY.fetch(req);
  }
  if(req.method==='POST'){
   const {event,payload}=await req.json();
   if(topic==='mindex.department.assignees.v1'){
   if(!['committed','content-committed','worship-committed'].includes(event)||!payload?.id)return deny();
   }else if(event!=='changed'||JSON.stringify(payload)!=='{}')return deny();
   const body=JSON.stringify({event,payload,topic});
   if(body.length>8192)return deny(413);
   if(req.headers.get('x-lab-mode')==='socket')return env.RELAY.fetch('https://relay/events',{method:'POST',headers:{'x-stream':id,'x-topic':topic},body});
   await db.prepare('INSERT INTO lab_events(origin,payload) VALUES(?,?)').bind(id,body).run();
   return json({ok:true});
  }
  const n=Number(url.searchParams.get('after'));
  if(!Number.isSafeInteger(n)||n<0)return deny();
  const rows=await db.prepare('SELECT n,origin,payload FROM lab_events WHERE n>? ORDER BY n LIMIT 50').bind(n).all();
  return json({n:rows.results.at(-1)?.n??n,messages:rows.results.filter(r=>r.origin!==id).map(r=>JSON.parse(r.payload)).filter(m=>m.topic===topic)});
 }
 if(!url.pathname.startsWith('/rest/v1/'))return deny();
 if(url.pathname==='/rest/v1/mindex_bulletins'&&req.method==='PATCH'){
  // Request-local instrumentation only. No record ids or payloads in timing data.
  const timings=[];
  async function measure(name,run){
   const start=Date.now(),value=await run();
   timings.push(name+';dur='+(Date.now()-start));
   if(Array.isArray(value))timings.push(name+'Sql;dur='+value.reduce((n,r)=>n+Number(r.meta?.duration||0),0).toFixed(3));
   return value;
  }
  const app=api({APP:{
   prepare:sql=>db.prepare(sql),
   batch:stmts=>measure(stmts.length===2?'prepare':'commit',()=>db.batch(stmts))
  },HISTORY:db,BIBLE:db});
  const response=await measure('worker',()=>bridge.fetch(req,{API:{
   ...app,read:(kind,...args)=>measure(kind,()=>app.read(kind,...args))
  }}));
  const stream=req.headers.get('x-stream'),project=req.headers.get('x-project');
  if(response.ok&&req.headers.get('x-lab-mode')==='commit'&&/^[a-f0-9-]{36}$/.test(stream)&&/^https:\/\/127[.]0[.]0[.]1:\d+$/.test(project)){
   const data=await response.clone().json();
   const sid=(Array.isArray(data)?data[0]:data)?.service_id;
   if(sid)try{
    const topic='mindex.department.assignees.v1';
    const payload={id:crypto.randomUUID(),kind:'bulletin',recordId:sid,project};
    const sent=await measure('relay',()=>env.RELAY.fetch('https://relay/events',{method:'POST',headers:{'x-stream':stream,'x-topic':topic},body:JSON.stringify({event:'content-committed',payload,topic})}));
    if(sent.ok)response.headers.set('x-published',sid);
   }catch{ /* The client still sends the invalidation. */ }
  }
  response.headers.set('Server-Timing',timings.join(', '));
  return response;
 }
 return bridge.fetch(req,{API:api({APP:db,HISTORY:db,BIBLE:db})});
}};
