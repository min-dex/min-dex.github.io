import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {beginRollbackWindow} from './rollback.mjs';
import gateway from './device-access.mjs';
import {remoteFence} from './test-remote-fence.mjs';
const remote=process.argv.includes('--remote-lab')?await remoteFence():null;
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'isolated',modules:true,
 script:'export default {fetch(){return new Response(null,{status:404})}}',
 compatibilityDate:'2026-03-01',d1Databases:['APP']}]}));
try{
 const APP=remote?.APP??await mf.getD1Database('APP','isolated');
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const {syncDevice}=await import('./device-sync.mjs');
 const {api}=await import('./api.mjs');
 const {randomUUID,randomBytes,createHash}=await import('node:crypto');
 const token=randomBytes(32).toString('hex');
 const owner=createHash('sha256').update(token).digest('hex');
 const rows=[{key:'mindex.demo',value:'a',revision:'1',requestId:randomUUID()}];
 let timeout=false;
 const source={async rpc(name,args){
  assert(args.p_token===token&&args.p_scope==='device');
  if(name==='mindex_state_read_page_v1')return {data:{rows,version:'one',total:rows.length}};
  assert.equal(name,'mindex_state_read_delta_v1');
  return timeout?{error:{code:'57014'}}:{data:rows.filter(r=>r.revision!==args.p_revisions[r.key])};
 }};
 const run=()=>syncDevice(APP,source,token);
 let lost=false;
 const unreliable={prepare:q=>APP.prepare(q),async batch(batch){
  const result=await APP.batch(batch);
  if(!lost){lost=true;throw Error('Network connection lost.')}
  return result;
 }};
 const env={API:api({APP}),APP_ORIGIN:'https://fixture.invalid',preCutoverSync:t=>syncDevice(unreliable,source,t)};
 const query=(name,t=token)=>gateway.fetch(new Request(env.APP_ORIGIN+'/rest/v1/rpc/'+name,{
  method:'POST',headers:{'x-mindex-write':'1',origin:env.APP_ORIGIN,'x-mindex-device':token,'content-type':'application/json'},
  body:JSON.stringify({p_scope:'device',p_token:t})}),env);
 assert.equal((await query('mindex_state_write_v1')).status,403);
 assert.equal((await query('mindex_state_read_v1','d'.repeat(64))).status,403);
 assert.deepEqual(await (await query('mindex_state_read_v1')).json(),rows);
 assert(lost);
 console.log('PASS lost write response, read-only gateway automatic catch-up and device binding');
 assert.equal(await run(),0);
 Object.assign(rows[0],{value:null,revision:'2',requestId:randomUUID()});
 rows.push({key:'mindex.test',value:'test',revision:'1',requestId:randomUUID()});
 timeout=true;
 assert.equal(await run(),2);
 assert.deepEqual(await api({APP}).importedState(owner,'device'),rows);
 rows.shift();await assert.rejects(run(),/missing/);
 timeout=false;
 const newer={...rows[0],revision:'3',value:'new',requestId:randomUUID()};
 await assert.rejects(syncDevice(APP,{async rpc(){
  rows[0]=newer;await run();
  return {data:[{...newer,revision:'2',value:'old'}]};
 }},token),/replica conflict/);
 assert.equal((await api({APP}).importedState(owner,'device','','mindex.test'))[0].value,'new');
 if(process.argv.includes('--remote-read')){
  globalThis.window={};
  await import('../../mindex.public-config.js');
  const {url,anonKey}=window.MINDEX_SUPABASE;
  delete globalThis.window;
  assert.equal(new URL(url).origin,'https://tdulobbnppmpiqqxbvqy.supabase.co');
  const {createClient}=await import('@supabase/supabase-js');
  const client=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
  assert.equal(await syncDevice(APP,client,randomBytes(32).toString('hex')),0);
  console.log('PASS remote read-only delta for synthetic empty namespace');
 }
 await beginRollbackWindow(APP);
 if(!remote)await (await import("./test-prepare-latency.mjs")).prepareLatency(APP);
 await assert.rejects(run(),/imports closed/);
 console.log('PASS device delta, paging, tombstone, missing key, concurrent update, cutover guard');
}finally{try{await mf.dispose()}finally{await remote?.close()}}
