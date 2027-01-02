// Local only. Test both routes against one D1 and the existing private notice service.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {beginRollbackWindow} from './rollback.mjs';
import gateway from './edge-gateway.mjs';
import pages from './sync-pages.mjs';

const mf=new Miniflare(convertV4MiniflareOptions({workers:[{
 name:'private',modules:['remote-room.mjs','remote-state.mjs','notices.mjs'].map(path=>({path,type:'ESModule'})),
 compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],d1Databases:['APP'],
 durableObjects:{NOTICES:{className:'Notices',useSQLite:true},REMOTE:{className:'RemoteRoom',useSQLite:true}}
}]}));
try{
 const APP=await mf.getD1Database('APP','private');
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 await beginRollbackWindow(APP);
 await APP.prepare((await readFile('worship-list.sql','utf8')).trim()).run();
 const origin='https://min-dex.github.io',site='https://mindex-sync.invalid';
 const env={APP,WORSHIP_LIST:'1',HISTORY:{},CUTOVER:'active',ROLLBACK_CAPTURE:'1',SYNC_ORIGIN:site,
  REALTIME:{fetch:req=>mf.dispatchFetch(req.url,{headers:Object.fromEntries(req.headers)})}};
 const serviceId=randomUUID();
 const call=async(server,name,args)=>{
  const path='/rest/v1/rpc/'+name+'_v1';
  const r=await server.fetch(new Request((server===pages?site:'https://old.invalid')+path,{
   method:'POST',headers:{origin,'content-type':'application/json','x-mindex-write':'1'},body:JSON.stringify(args)
  }),env);
  assert.equal(r.headers.get("cache-control"),"no-store");
  assert.equal(r.status,200, name+' '+r.status);
  assert.equal(r.headers.get('access-control-allow-origin'),origin);
  return r.json();
 };
 for(const [body,status] of [['{',400],['null',400],['[]',400],[' '.repeat(5000001),413]]){
  const response=await gateway.fetch(new Request('https://old.invalid/rest/v1/rpc/create_worship_service_v1',{
   method:'POST',headers:{origin,'content-type':'application/json','x-mindex-write':'1'},body
  }),env);
  assert.equal(response.status,status);
 }
 const req={protocolVersion:1,serviceId,serviceDate:'2027-01-01',serviceTypeId:'external',requestId:randomUUID(),
  metadataPatch:{title:'test'},sections:[],elements:[],document:{sourceText:''}};
 assert.equal((await call(gateway,'create_worship_service',{req})).committedRevision,'1');
 const connect=async server=>{
  const r=await server.fetch(new Request((server===pages?site:'https://old.invalid')+'/notices',
   {headers:{origin,Upgrade:'websocket'}}),env);
  assert.equal(r.status,101);
  const ws=r.webSocket;ws.accept();
  return ws;
 };
 const a=await connect(gateway),b=await connect(pages);
 function next(ws){
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('missing notification')),3000);
   ws.addEventListener('message',e=>{clearTimeout(timer);resolve(JSON.parse(e.data))},{once:true});
  });
 }
 for(const ws of [a,b]){
  const ready=next(ws);ws.send(JSON.stringify({topic:'mindex.department.assignees.v1'}));assert((await ready).ready);
 }
 for(const [from,to,writer,reader,n] of [[a,b,gateway,pages,1],[b,a,pages,gateway,2]]){
  const title='edit '+n;
  const patch={protocolVersion:1,serviceId,requestId:randomUUID(),expectedRevision:String(n),metadataPatch:{title},elementPatches:[],document:{sourceText:''}};
  assert.equal((await call(writer,'save_worship_service',{req:patch})).committedRevision,String(n+1));
  assert((await call(reader,'save_worship_service',{req:patch})).replayed);
  const payload={serviceId,project:'same',id:randomUUID()};
  const peer=next(to),ack=next(from);
  from.send(JSON.stringify({event:'worship-committed',id:n,payload}));
  assert.deepEqual((await peer).payload,payload);assert.equal((await ack).ack,n);
  const summary=await APP.prepare('SELECT revision,summary FROM worship_list WHERE id=?').bind(serviceId).first();
  assert.equal(summary.revision,n+1);
  assert.equal(JSON.parse(summary.summary).title,title);
  for(const enabled of ['1','0']){
   const url='https://old.invalid/rest/v1/mindex_worship_services?select=id,save_revision&id=in.('+serviceId+')';
   const result=await gateway.fetch(new Request(url,{headers:{origin}}),{...env,WORSHIP_LIST:enabled});
   assert.deepEqual(await result.json(),[{id:serviceId,save_revision:n+1}]);
  }
  const saved=await call(reader,'get_worship_service',{sid:serviceId});
  assert.equal(saved.service.title,title);assert.equal(String(saved.revision),String(n+1));
 }
 a.close();b.close();
 console.log('PASS shared D1, cross-route replay and bidirectional notifications');
}finally{await mf.dispose()}
