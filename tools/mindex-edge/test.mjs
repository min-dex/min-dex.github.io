import bridge from './bridge.mjs';
import pagesStage from './pages-stage.mjs';
import {readPraise,sendLabRequest} from './praise-transport.mjs';
import {api as createApi} from './api.mjs';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare');
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
assert.equal(config.workers_dev,false);
assert.equal(config.preview_urls,false);
const mf=new Miniflare(convertV4MiniflareOptions({workers:[
 {name:'caller',modules:true,compatibilityDate:config.compatibility_date,
  serviceBindings:{API:config.name},
  script:'export default {async fetch(req,env){const [method,...args]=await req.json();try{return Response.json(await env.API[method](...args))}catch(e){return new Response("rejected",{status:400})}}}'},
 {name:'probe',compatibilityDate:config.compatibility_date,serviceBindings:{API:config.name},
  bindings:{PROBE:'probe-0000000000000001',EXPIRES:String(Date.now()+60000)},
  modules:[{type:'ESModule',path:'probe.mjs'}]},
 {name:config.name,compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,
  modules:[{type:'ESModule',path:'worker.mjs'},{type:'ESModule',path:'rollback-media.mjs'},{type:'ESModule',path:'api.mjs'}],d1Databases:['APP','BIBLE','HISTORY']}
] }));
const rpc=async(...args)=>{
 const r=await mf.dispatchFetch('http://caller.local/',{method:'POST',body:JSON.stringify(args)});
 if(!r.ok)throw Error('rejected');
 return r.json();
};
try{
 const db={};
 for(const name of ['APP','BIBLE','HISTORY']){
   db[name]=await mf.getD1Database(name,config.name);
   const sql=readFileSync(name.toLowerCase()+'.sql','utf8').split(';').filter(s=>s.trim()).map(s=>db[name].prepare(s));
   await db[name].batch(sql);
 }
 const probe=await mf.getWorker('probe');
 const probeId='probe-0000000000000001';
 await probe.scheduled();
 assert.equal((await rpc('read','settings',probeId)).label,'PASS');
 await probe.scheduled();
 assert.equal((await rpc('read','settings',probeId)).revision,2);
 for(const t of ['recovery','heads','revisions']) await db.APP.prepare('DELETE FROM '+t+' WHERE id=?').bind(probeId).run();
 const api=await mf.getWorker(config.name);
 assert.equal((await api.fetch('https://stage.invalid/')).status,404);
 const body={slides:Array.from({length:300},(_,n)=>({n,title:'테스트 🎵 '+n,content:'합성 본문'.repeat(32)}))};
 const a={kind:'worship',id:'demo',device:'a',expected:0,requestId:'req1',label:'예배',body};
 assert.deepEqual(await rpc('save',a),{revision:1,replayed:false});
 const editors=['b','c'].map(device=>({...a,device,requestId:device,expected:1,body:{...body,device}}));
 const result=await Promise.all(editors.map(x=>rpc('save',x)));
 const w=result.findIndex(r=>r.revision===2);
 assert.ok(w>=0);assert.equal(result[1-w].error,'REVISION_CONFLICT');
 const loser=editors[1-w],win=editors[w],key=['worship','demo'];
 const drafts=await rpc('drafts',loser.device,...key);
 assert.equal(drafts.length,1);
 const draft=await rpc('recover',loser.device,...key,drafts[0].request_id);
 assert.deepEqual(draft.body,loser.body);
 assert.equal(await rpc('recover',win.device,...key,loser.requestId),null);
 assert.equal((await rpc('save',{...loser,body:{}})).error,'REQUEST_ID_REUSED');
 assert.deepEqual((await rpc('read',...key)).body,win.body);
 assert.deepEqual(await rpc('save',win),{revision:2,replayed:true});
 const fixed={...loser,expected:2,requestId:'reviewed',body:draft.body};
 assert.equal((await rpc('save',fixed)).revision,3);
 assert.equal((await rpc('save',a)).replayed,true);
 assert.equal((await rpc('list','worship'))[0].revision,3);
 assert.deepEqual((await rpc('read',...key,1)).body,body);
 assert.equal((await rpc('read',...key)).body.slides.length,300);
 assert.equal((await db.APP.prepare('SELECT count(*) n FROM revisions').first()).n,3);
 await assert.rejects(rpc('save',{...a,expected:-1}));
 await db.APP.prepare("CREATE TRIGGER reject_test BEFORE INSERT ON heads WHEN NEW.id='fail' BEGIN SELECT RAISE(ABORT,'forced'); END").run();
 await assert.rejects(rpc('save',{...a,id:'fail'}));
 assert.equal(await rpc('read','worship','fail'),null);
 assert.deepEqual((await rpc('recover','a','worship','fail','req1')).body,body);
 for(const kind of ['praise','bulletin','calendar','schedule','template','media','settings']){
   await rpc('save',{...a,kind,body:{kind}});
   assert.deepEqual((await rpc('read',kind,a.id)).body,{kind});
 }
 const bulletin={...a,kind:'bulletin',expected:1,bulletinPatch:true,requestId:'patch',
  body:{service_id:a.id,revision:2,content:{text:'draft'},layout:{}}};
 await db.APP.prepare("CREATE TRIGGER fail_patch BEFORE INSERT ON heads WHEN NEW.kind='bulletin' BEGIN SELECT RAISE(ABORT,'forced'); END").run();
 await assert.rejects(rpc('save',bulletin));
 assert.equal((await rpc('read','bulletin',a.id)).revision,1);
 assert.deepEqual((await rpc('recover',a.device,'bulletin',a.id,'patch')).body,bulletin.body);
 await db.APP.prepare("DROP TRIGGER fail_patch").run();
 assert.deepEqual(await rpc('save',bulletin),{revision:2,replayed:false});
 assert.deepEqual(await rpc('save',bulletin),{revision:2,replayed:true});
 assert.equal((await rpc('drafts',a.device,'bulletin',a.id)).length,0);
 assert.equal((await rpc('save',{...bulletin,requestId:'another'})).error,'REVISION_CONFLICT');
 const deleted={...a,id:'deleted'};
 await rpc('save',deleted);
 await rpc('atomic','delete:deleted','remove','a'.repeat(64),[{kind:'worship',id:'deleted',expected:1,body:null}],{deleted:true});
 assert.equal((await rpc('save',deleted)).replayed,true);
 assert.equal(await rpc('revision','worship','deleted'),null);
 assert.equal((await rpc('save',{...deleted,kind:'bulletin'})).error,'REVISION_CONFLICT');
 assert.equal(await rpc('revision','bulletin','deleted'),null);
 console.log('PASS tombstone survives retry and orphan bulletin rejected');
 console.log('PASS full bulletin forced rollback, recovery, retry, replay and stale rejection');
 await db.BIBLE.batch(["INSERT INTO translations VALUES('test','시험',1)","INSERT INTO books VALUES(1,'시험','시')",
   "INSERT INTO verses VALUES('test',1,1,1,'a'),('test',1,1,2,'b')"].map(s=>db.BIBLE.prepare(s)));
 assert.deepEqual(await rpc('scripture','test',1,1,2),[{verse:2,body:'b'}]);
 const packed=value=>{
  const bytes=JSON.stringify(value);
  return [createHash('sha256').update(bytes).digest('hex'),gzipSync(bytes).toString('hex')];
 };
 await db.APP.prepare("INSERT INTO import_catalog VALUES('mindex_scriptures','s',?,unhex(?))").bind(...packed({id:'s'})).run();
 assert.deepEqual(await rpc('catalog','mindex_scriptures'),[{id:'s'}]);
 await assert.rejects(rpc('catalog','mindex_single_song.issued_ids'));
 const chapter=[{verse:1,text:'one',is_active:true},{verse:2,text:'two',is_active:false},{verse:100001,text:'end',is_active:true}];
 await db.BIBLE.prepare("INSERT INTO scripture_chapters VALUES('test',1,2,?,unhex(?))").bind(...packed(chapter)).run();
 assert.deepEqual(await rpc('chapter','test',1,2),chapter);
 assert.deepEqual(await rpc('scripture','test',1,2,2),[{verse:100001,body:'end'}]);
 await db.BIBLE.prepare("INSERT INTO scripture_meta VALUES('translation','test',?)").bind(JSON.stringify({id:'test',translation_key:'example'})).run();
 assert.equal((await rpc('translationRows'))[0].translation_key,'example');
 const entry={owner_hash:'shared',scope:'shared',key:'mindex.test',revision:5,value:null,request_id:'last'};
 await db.APP.prepare("INSERT INTO imported_state VALUES('shared','shared','mindex.test',5,?,unhex(?))").bind(...packed(entry)).run();
 assert.equal((await rpc('importedState','shared','shared'))[0].value,null);
 await assert.rejects(rpc('importedState','shared','device'));
 assert.deepEqual(await rpc('importedState','a'.repeat(64),'device'),[]);
 await rpc('seedState','shared','shared',entry.key,'client','entry');
 const edit={kind:'settings',id:'entry',expected:5,device:'client',requestId:'change',label:'client',body:{key:entry.key,value:'new'}};
 assert.equal((await rpc('save',edit)).revision,6);
 await rpc('seedState','shared','shared',entry.key,'client','entry');
 assert.equal((await rpc('read','settings','entry')).body.value,'new');
 assert.equal((await rpc('readMany','settings',[{id:'entry',revision:6},{id:'entry',revision:5}]))[1].value,null);
 await db.HISTORY.prepare("INSERT INTO archive_zero VALUES('worship','zero',0,?,unhex(?),1)").bind(...packed({body:{original:true}})).run();
 assert.equal((await rpc('read','worship','zero',0)).body.original,true);
 console.log('PASS chapter metadata / imported state isolation and CAS / batch order / zero revision');
 {
  const local=createApi(db);
  const stateRpc=async(name,args)=> (await bridge.fetch(new Request('https://local.invalid/rest/v1/rpc/mindex_state_'+name+'_v1',
   {method:'POST',body:JSON.stringify(args)}),{API:local})).json();
  const device={p_scope:'device',p_token:'b'.repeat(64)};
  const project='https://fixture.supabase.co';
  const pending='mindex.atomic.pending.v2:["'+project+'","fixture"]';
  const write=(p_key,args=device)=>stateRpc('write',{p_key,p_value:'fixture',p_revision:'0',p_request_id:crypto.randomUUID(),...args});
  assert.equal((await write(pending,{p_scope:'shared'})).message,'PRIVATE_STATE_REQUIRED');
  assert.equal((await write('mindex.theme',{p_scope:'shared'})).revision,'1');
  for(const k of ['mindex.auth','mindex.other:'+project,pending+'credential',pending.replace('.co"', '.co.evil"')]){
   assert.equal((await write(k)).message,'INVALID_STATE_VALUE');
  }
  const session={...device,p_scope:'session:'+crypto.randomUUID()};
  const bulletin='mindex.bulletin.template:'+project+':fixture';
  assert.equal((await write(bulletin,session)).revision,'1');
  assert.equal((await stateRpc('read',session))[0].key,bulletin);
  assert.deepEqual(await stateRpc('read',{...session,p_scope:'session:'+crypto.randomUUID()}),[]);
  assert.deepEqual(await stateRpc('read',device),[]);
  assert.equal((await write(pending)).revision,'1');
  assert.equal((await stateRpc('read',device))[0].key,pending);
  assert.deepEqual(await stateRpc('read',{...device,p_token:'c'.repeat(64)}),[]);
  assert.equal((await stateRpc('read',{...device,p_token:[device.p_token]})).message,'INVALID_STATE_SCOPE');
  console.log('PASS state scope, shared allowlist, pending project keys and private token isolation');
 }
 // Exercise the actual adapter SQL with D1 metering, without any remote bindings.
 const measured=[];
 const meter=database=>({batch:async statements=>{
   const results=await database.batch(statements.map(s=>s.bound));
   measured.push(results.reduce((sum,r)=>sum+r.meta.rows_read,0));
   return results;
 },prepare:sql=>({bind:(...args)=>({bound:database.prepare(sql).bind(...args),all:async()=>{
   const result=await database.prepare(sql).bind(...args).all();
   measured.push(result.meta.rows_read);
   return result;
 }})})});
 const local=createApi({APP:meter(db.APP),BIBLE:meter(db.BIBLE)});
 const seq='WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1905) ';
 await db.APP.prepare(seq+"INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) SELECT 'praise','p'||i,1,'r',?,unhex(?) FROM n").bind(...packed({body:{ok:true}})).run();
 await db.APP.prepare(seq+"INSERT INTO import_catalog SELECT 'mindex_songs','p'||i,?,unhex(?) FROM n").bind(...packed({ok:true})).run();
 await db.BIBLE.prepare(seq+"INSERT INTO scripture_chapters SELECT 'test',1,i,?,unhex(?) FROM n WHERE i BETWEEN 3 AND 150").bind(...packed(chapter)).run();
 const refs=Array.from({length:44},(_,i)=>({id:'p'+(1905-i),revision:1}));
 assert.equal((await local.readMany('praise',refs)).length,44);
 assert.deepEqual(await local.catalog('mindex_songs',['p1','p1','absent']),[{ok:true}]);
 assert.deepEqual((await local.chapters('test',[[1,150],[1,2],[1,150]])).map(r=>r[1]),[150,2,150]);
 console.log('Local D1 rows read (batch, catalog, chapters)',measured);
 assert.deepEqual((await rpc('readMany','settings',[6,5,6].map(revision=>({id:'entry',revision})))).map(r=>r.value),['new',null,'new']);
 await assert.rejects(rpc('readMany','praise',[refs[0],{id:'missing',revision:1}]));
 assert.deepEqual(await rpc('catalog','mindex_songs',[]),[]);
 await assert.rejects(rpc('catalog','mindex_songs',false));
 assert.deepEqual(measured,[44,44,6,6]);
 for(const n of [8,16,23,24,25,32,40,43,44,45,64]){
   measured.length=0;
   const batch=Array.from({length:n},(_,i)=>refs[i%44]);
   const result=await local.readMany('praise',batch);
   assert.equal(result.length,n);
   assert.equal(measured.length,n<24?1:2);
   if(n>=24)assert.deepEqual(measured.slice().sort((a,b)=>a-b),[2*Math.floor(n/2),2*Math.ceil(n/2)]);
   assert.equal(measured.reduce((a,b)=>a+b,0),2*n);
 }
 measured.length=0;
 const repeated=Array.from({length:43},()=>({id:'entry',revision:6}));
 assert.equal((await local.readMany('settings',repeated)).length,43);
 assert.deepEqual(measured,[86]);
 const ends=[{id:'left',revision:1},{id:'right',revision:1}];
 for(const {id} of ends)await db.APP.prepare("INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) VALUES('praise',?,1,'r',?,unhex(?))").bind(id,...packed({body:{service:id}})).run();
 assert.deepEqual(await local.latestPraise(['right','missing','left','right']),[{service:'left'},{service:'right'}]);
 await db.APP.prepare("INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) VALUES('praise','right',2,'newer',?,unhex(?))").bind(...packed({body:{service:'updated'}})).run();
 assert.deepEqual(await rpc('latestPraise',['right','right']),[{service:'updated'}]);
 assert.deepEqual(await local.latestPraise([]),[]);
 await assert.rejects(local.latestPraise(['invalid id']));
 measured.length=0;
 assert.equal((await local.latestPraise(refs.slice(0,43).map(r=>r.id))).length,43);
 assert.deepEqual(measured.sort((a,b)=>a-b),[7,12,12,12]);
 assert.equal(measured.reduce((a,b)=>a+b,0),43);
 assert.equal((await rpc('latestPraise',Array.from({length:130},(_,i)=>'p'+(i+1)))).length,130);
 {
   const ids=refs.slice(0,43).map(r=>r.id);
   const body=JSON.stringify({ids}), auth='Bearer '+'a'.repeat(64);
   const sha=x=>createHash('sha256').update(x).digest('hex');
   const env={APP:db.APP,ORIGIN:'http://127.0.0.1:8000',PROOF:sha(auth),BATCH:sha(body),EXPIRES:Date.now()+60000};
   const path='/rest/v1/rpc/get_single_praise_records_v1';
   const call=(over={},config={})=>pagesStage.fetch({
     url:'https://example.invalid'+path,method:'POST',cf:{country:'KR',colo:'ICN'},
     headers:new Headers({Origin:env.ORIGIN,Authorization:auth,'Content-Length':String(body.length)}),
     text:async()=>body,...over
   },{...env,...config});
   assert.equal((await call({method:'OPTIONS'})).status,204);
   for(const over of [{headers:new Headers()},{cf:{country:'US'}},{method:'GET'},
     {url:'https://example.invalid/rest/v1/rpc/save_single_praise_record_v1'},{text:async()=>'{}'}])
     assert.equal((await call(over,{APP:null})).status,404);
   for(const EXPIRES of [0,'',undefined,'NaN',Date.now()+700000])
     assert.equal((await call({},{EXPIRES,APP:null})).status,404);
   const result=await call();
   assert.deepEqual(await result.json(),await local.latestPraise(ids));
   assert.equal(result.headers.get('Timing-Allow-Origin'),env.ORIGIN);
   const headers=new Headers({Origin:env.ORIGIN,Authorization:auth,'Content-Length':String(body.length),
     Accept:'application/json; profile=packed','Accept-Encoding':'gzip, br'});
   const envelope='b'.repeat(64)+'\n'+body;
   const plain={headers:new Headers({Origin:env.ORIGIN,'Content-Type':'text/plain',
     'Content-Length':String(envelope.length)}), text:async()=>envelope};
   const trial={ENVELOPE:sha(envelope)};
   assert.equal((await call(plain)).status,404);
   for(const invalid of [body,envelope+' ', 'a'.repeat(64)+'\n'+body])
     assert.equal((await call({...plain,text:async()=>invalid},{...trial,APP:null})).status,404);
   assert.deepEqual(await (await call(plain,trial)).json(),await local.latestPraise(ids));
   plain.headers.set('Cookie','test=1');
   assert.equal((await call(plain,trial)).status,404);
   const packedResponse=await call({headers});
   assert.equal(packedResponse.headers.get('Content-Encoding'),'gzip');
   assert.deepEqual(JSON.parse(gunzipSync(await packedResponse.arrayBuffer())),await local.latestPraise(ids));
   headers.set('Accept-Encoding','gzip;q=0');
   assert.equal((await call({headers})).headers.get('Content-Encoding'),null);
   const stats=JSON.parse(result.headers.get('X-Mindex-Route'));
   assert.deepEqual([stats.entry,stats.calls,stats.reads,stats.writes],['ICN',4,43,0]);
 }
 const ordered=[ends[0],...refs,ends[1],ends[0]];
 const services=await local.readMany('praise',ordered,true);
 assert.deepEqual([services[0],...services.slice(-2)],['left','right','left']);
 await assert.rejects(local.readMany('praise',[...refs,{id:'absent',revision:1}]));
 measured.length=0;
 await assert.rejects(local.readMany('praise',[...refs,{id:'bad id',revision:1}]));
 assert.equal(measured.length,0);
 const raw=JSON.stringify({body:{old:true}});
 await db.HISTORY.prepare("INSERT INTO archives VALUES('worship','old',1,?,unhex(?),1)").bind(createHash('sha256').update(raw).digest('hex'),gzipSync(raw).toString('hex')).run();
 assert.equal((await rpc('read','worship','old',1)).body.old,true);
 console.log('PASS private RPC / 300 slides / concurrent CAS / recovery / retry / rollback / other records / Bible / archive');
 const {installBulletinClock}=await import('./bulletin-clock.mjs');
 const APP=db.APP;
 await APP.prepare("INSERT OR IGNORE INTO heads SELECT kind,id,revision,id,id,0 FROM revisions WHERE kind='praise' AND revision=1 AND id GLOB 'p[0-9]*'").run();
 const fast=createApi({APP:meter(APP),BULLETIN_CLOCK:'1'});
 const token=async(id=a.id)=>(await fast.bulletinEditor(id,false)).dependencies;
 await assert.rejects(token());
 const writeCost=async()=>{
  const results=await APP.batch([
   APP.prepare("DELETE FROM heads WHERE kind='praise' AND id='p1'"),
   APP.prepare("INSERT INTO heads VALUES('praise','p1',1,'','',0)")
  ]);
  return results.map(r=>r.meta.rows_written);
 };
 const beforeCost=await writeCost();
 await installBulletinClock(APP);
 const afterCost=await writeCost();
 console.log('D1 delete / insert rows written',beforeCost,afterCost);
 assert.deepEqual(afterCost,beforeCost.map(n=>n+1));
 const first=await token();
 assert.deepEqual((await fast.bulletinEditor(a.id)).row,(await local.bulletinEditor(a.id)).row);
 assert.equal((await fast.bulletinEditor(a.id)).dependencies,first);
 const timings=[[],[]],reads=[[],[]];
 for(let i=0;i<104;i++)for(const side of [i%2,1-i%2]){
  measured.length=0;
  const start=performance.now();
  await [local,fast][side].bulletinEditor(a.id,false);
  if(i>=4){timings[side].push(performance.now()-start);reads[side].push(measured[0])}
 }
 for(const i of [0,1]){
  const ms=timings[i].sort((a,b)=>a-b);
  console.log('bulletin',i?'clock':'scan','reads',Math.max(...reads[i]),'median',ms[49].toFixed(2),'p95',ms[94].toFixed(2));
 }
 assert.ok(Math.min(...reads[0])>=1905 && Math.max(...reads[1])===1);
 const other=await token('other');
 for(const n of [2,3]){
  const save=()=>createApi({APP,BULLETIN_CLOCK:"1"}).save({...bulletin,expected:n,requestId:'clock'+n,body:{...bulletin.body,revision:n+1}});
  assert.equal((await save()).revision,n+1);
  assert.equal(await token(),first);
  const changed=await token('other');
  assert.notEqual(changed,other);
  assert.equal((await save()).replayed,true);
  assert.equal(await token('other'),changed);
 }
 const liveApi=createApi({APP,BULLETIN_CLOCK:'1'});
 const callLive=async(method,params,API=liveApi)=>{
  const res=await bridge.fetch(new Request('https://local.invalid/rest/v1/rpc/'+method,{method:'POST',body:JSON.stringify(params)}),{API});
  assert.equal(res.status,200);
  return res.json();
 };
 const status=()=>callLive('get_praise_storage_status_v1',{});
 const rev=String(await liveApi.revision('worship',a.id));
 const changes=()=>callLive('get_presenter_live_changes_v1',{sid:a.id,known_revision:rev,known_praise:{p2:1,p1:1}});
 const {installPraisePoll}=await import('./praise-poll.mjs');
 await installPraisePoll(APP);
 const compact=createApi({APP,BULLETIN_CLOCK:'1',PRAISE_POLL:'1'});
 const comparePoll=async()=>{
   const index=await liveApi.praiseIndex();
   assert.deepEqual(await compact.praiseIndex(),index);
   assert.deepEqual(await compact.praiseStatus(),await status());
 };
 await comparePoll();
 const originalStatus=await status();
 assert.deepEqual(originalStatus,await callLive('get_praise_storage_status_v1',{}, {praiseIndex:liveApi.praiseIndex}));
 assert.deepEqual(await changes(),{worshipChanged:false,praise:{missing:[],changed:[]}});
 assert.deepEqual(await callLive('get_worship_service_if_changed_v1',{sid:a.id,known_revision:rev}),{status:'unchanged'});
 assert.deepEqual(await callLive('get_worship_service_if_changed_v1',{sid:a.id,known_revision:'0'}),{status:'changed',aggregate:(await liveApi.read('worship',a.id)).body});
 assert.deepEqual(await callLive('get_worship_service_if_changed_v1',{sid:'deleted',known_revision:'1'}),{status:'missing'});
 const fortyThree=Array.from({length:43},(_,i)=>'p'+(i+1));
 measured.length=0;
 assert.deepEqual((await fast.pollRevisions(a.id,fortyThree)).songs,fortyThree.map(()=>1));
 assert.deepEqual(measured,[45]);
 measured.length=0;
 await fast.pollRevisions(a.id,fortyThree);
 assert.deepEqual(measured,[1]);
 const ids=Array.from({length:130},(_,i)=>'p'+(i+1));
 assert.deepEqual((await liveApi.pollRevisions(null,ids)).songs,ids.map(()=>1));
 measured.length=0;
 await fast.pollRevisions(a.id,['p1','p2']);
 await fast.praiseStatus();
 assert.deepEqual(measured,[1,1]);
 const remove=APP.prepare("DELETE FROM heads WHERE kind='praise' AND id='p1'");
 await assert.rejects(APP.batch([remove,APP.prepare("INSERT INTO bulletin_clock SELECT * FROM bulletin_clock")]));
 assert.equal(await token(),first);
 await comparePoll();
 await remove.run();
 await comparePoll();
 assert.deepEqual((await changes()).praise.missing,['p1']);
 assert.notEqual((await status()).manifest,originalStatus.manifest);
 const next=await token();
 assert.notEqual(next,first);
 await APP.prepare("INSERT INTO heads VALUES('praise','p1',1,'','',0)").run();
 assert.notEqual(await token(),next);
 await comparePoll();
 assert.deepEqual(await status(),originalStatus);
 assert.deepEqual((await changes()).praise.missing,[]);
 const afterInsert=await token();
 const beforeOther=await token('other');
 await APP.prepare("DELETE FROM heads WHERE kind='bulletin' AND id=?").bind(a.id).run();
 assert.equal(await token(),afterInsert);
 assert.notEqual(await token('other'),beforeOther);
 await liveApi.save({...a,kind:'praise',id:'p1',body:{revision:2},expected:1,requestId:'changed'});
 await comparePoll();
 assert.deepEqual((await changes()).praise.changed,[{revision:2}]);
 const tag=()=>APP.prepare("SELECT tag FROM praise_poll").first('tag');
 const previousTag=await tag();
 await liveApi.save({...a,expected:Number(rev),requestId:'worship-edit'});
 assert.deepEqual(await changes(),{worshipChanged:true});
 assert.equal(await tag(),previousTag);
 await APP.prepare('UPDATE praise_poll SET entries=NULL,tag=hex(randomblob(16))').run();
 await comparePoll();
 console.log('PASS cold praise manifest, insert, delete, replay, update, unrelated writes and fallback');
 const head=async()=> (await bridge.fetch(new Request('https://local.invalid/rest/v1/mindex_worship_services?select=id,save_revision&id=eq.legacy'),{API:liveApi})).json();
 assert.deepEqual(await head(),[]);
 for(const n of [0,1]){
  await liveApi.save({...a,id:'legacy',expected:n,body:{service:{id:'legacy',save_revision:0},revision:String(n+1)},requestId:'legacy'+n});
  assert.deepEqual(await head(),[{id:'legacy',save_revision:n===0?0:2}]);
 }
 await APP.prepare("DELETE FROM heads WHERE kind='worship' AND id='legacy'").run();
 assert.deepEqual(await head(),[]);
 await APP.prepare('DELETE FROM bulletin_clock').run();
 await assert.rejects(token(),/MISSING_BULLETIN_CLOCK/);
 console.log('PASS clock isolation, retry, transaction failure, delete and reinsert');
}finally{await mf.dispose()}

// Transient connection failures may retry exactly once, on this lookup only.
{
 const url='https://sample.invalid/rest/v1/rpc/get_single_praise_records_v1';
 const opts={method:'POST',body:'{"ids":[]}',redirect:'error'};
 for(const status of [400,401,403,404,429,500,502,503,504]){
   let calls=0;
   const res=await readPraise(async()=>{calls++;return new Response(null,{status})},url,opts);
   assert.equal(res.status,status);
   assert.equal(calls,status>=500?2:1);
 }
 let calls=0;
 const attempt=async()=>{if(!calls++)throw new TypeError('network');return new Response('ok')};
 assert.equal(await (await readPraise(attempt,url,opts)).text(),'ok');
 assert.equal(calls,2);
 await assert.rejects(readPraise(attempt,url.replace('get_single','save_single'),opts));
 await assert.rejects(readPraise(attempt,url,{...opts,signal:AbortSignal.abort()}));
 assert.equal(calls,2);
 const res=await readPraise(async()=>{calls++;return new Response(null,{status:503,headers:{'Retry-After':'10'}})},url,opts);
 assert.equal(res.status,503);
 assert.equal(calls,3);
 console.log('PASS scoped read retry, abort, authorization, backoff and write rejection');
}

{
 const root='http://127.0.0.1:18701/rest/v1/';
 const song=root+'rpc/get_praise_catalog_brief_v1';
 const editor=root+'mindex_worship_services?select=id,save_revision&id=eq.test';
 const post={method:'POST',body:Buffer.from('{}')};
 for(const [url,opts,headers,count] of [
   [song,post,{},2],[editor,{method:'GET'},{},2],[editor,post,{},1],
   [song,post,{'Retry-After':'2'},1],[song,post,{'X-Mindex-D1':'daily-limit'},1],
   [root+'rpc/save_worship',post,{},1]
 ]){
   let calls=0;
   const send=async()=>new Response(null,{status:++calls===1?503:200,headers});
   const r=await sendLabRequest(send,url,opts);
   assert.equal(calls,count);
   assert.equal(r.status,count===2?200:503);
 }
 console.log('PASS lab transient 503, quota and write isolation');
}
{
 const url='http://127.0.0.1:18701/rest/v1/rpc/get_praise_catalog_brief_v1';
 const ids=Array.from({length:169},(_,i)=>String(i));
 const options={method:'POST',body:Buffer.from(JSON.stringify({ids,expected_epoch:'local'}))};
 for(const failure of [0,429,502]){
   const sizes=[];
   const result=await sendLabRequest(async(_,opts)=>{
     const page=JSON.parse(opts.body);
     assert.equal(page.expected_epoch,'local');
     sizes.push(page.ids.length);
     if(sizes.length===1)return Response.json({code:1102},{status:503});
     if(failure&&sizes.length===3)return failure===429?new Response(null,{status:429}):Response.json([]);
     return Response.json(page.ids.map(id=>[id,1]));
   },url,options);
   assert.equal(result.status,failure||200);
   assert.deepEqual(sizes,failure?[169,50,50]:[169,50,50,50,19]);
   if(!failure)assert.deepEqual(await result.json(),ids.map(id=>[id,1]));
 }
 console.log('PASS oversized page recovery, ordering and partial failure');
}
