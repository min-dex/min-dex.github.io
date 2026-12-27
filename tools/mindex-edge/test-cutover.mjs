// Private recovery exercise in a disposable database. Never accepts live credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { openWorshipTestDb } from '../../tests/helpers/worship-test-db.mjs';

import {createRequire} from 'node:module';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import bridge from './bridge.mjs';
import {api} from './api.mjs';
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare');
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'isolated',modules:true,script:'export default {fetch(){return new Response(null,{status:404})}}',compatibilityDate:'2026-03-01',d1Databases:['APP']}]}));
const db = await openWorshipTestDb({ requirePostgres: true });
const scalar = async (sql, args = [], client = db) => Object.values((await client.query(sql, args)).rows[0])[0];
import {seedWorship} from './worship-fixture.mjs';
const sid = randomUUID(), section = randomUUID(), element = randomUUID(), slide = randomUUID();
const song = randomUUID(), version = randomUUID();
const read = () => scalar('select mindex_atomic_lab.read_service($1)', [sid]);

try {
  const original=await seedWorship({db,scalar,sid,section,element,slide,song,version});
  const APP=await mf.getD1Database('APP','isolated');
  await APP.batch((await fs.readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
  const API=api({APP,worshipReplay:true});
  const seed=await api({APP}).save({kind:'worship',id:sid,expected:0,requestId:randomUUID(),device:'seed',label:'original',body:original});
  assert.equal(seed.revision,1);
  const submit=async req=>{
    const r=await bridge.fetch(new Request('https://local.invalid/rest/v1/rpc/save_worship_service_v1',{method:'POST',body:JSON.stringify({req})}),{API});
    return r.json();
  };
  const edit=n=>({protocolVersion:1,serviceId:sid,requestId:randomUUID(),expectedRevision:String(n),
    metadataPatch:{title:'after-'+n},elementPatches:[{id:element,patch:{title:'update-'+n,config:{stage:n}}}],
    document:{sourceText:'after-'+n,custom:{keep:true}}});
  const setup=async()=>APP.prepare((await fs.readFile('worship-replay.sql','utf8')).trim()).run();
  await setup();
  const recover=async()=>{
    const {results}=await APP.prepare(`SELECT r.revision,r.request_id,hex(i.payload) AS packed,i.sha256 FROM revisions r
      LEFT JOIN worship_replay i USING(id,revision,request_id)
      WHERE r.kind='worship' AND r.id=? AND r.revision>1 ORDER BY r.revision`).bind(sid).all();
    assert.equal(results.length,(await API.revision('worship',sid))-1);
    return Promise.all(results.map(async(row,index)=>{
      if(!row.packed)throw Error('Unjournaled commit');
      const raw=gunzipSync(Buffer.from(row.packed,'hex'),{maxOutputLength:4194304});
      assert.equal(createHash('sha256').update(raw).digest('hex'),row.sha256);
      const req=JSON.parse(raw);
      assert.equal(req.serviceId,sid);
      assert.equal(req.requestId,row.request_id);
      assert.equal(row.revision,index+2);
      assert.equal(Number(req.expectedRevision),index+1);
      return {req,snapshot:(await API.read('worship',sid,row.revision)).body};
    }));
  };
  for(const n of [1,2]){
    const req=edit(n);
    if(n===1){
      await APP.prepare("CREATE TRIGGER fail_replay BEFORE INSERT ON worship_replay BEGIN SELECT RAISE(ABORT,'fixture'); END").run();
      assert.equal((await submit(req)).code,'22023');
      assert.equal(await API.revision('worship',sid),1);
      assert.equal((await API.drafts('preview','worship',sid)).length,1);
      await APP.prepare('DROP TRIGGER fail_replay').run();
    }
    const r=await submit(req);
    assert.equal(r.committedRevision,String(n+1));
    assert.equal((await submit(req)).replayed,true);
    if(n===2){
      await APP.prepare('ALTER TABLE worship_replay RENAME TO held').run();
      await setup();
      await assert.rejects(recover(),/Unjournaled commit/);
      await APP.prepare('DROP TABLE worship_replay').run();
      await APP.prepare('ALTER TABLE held RENAME TO worship_replay').run();
    }
  }
  const stale=edit(1);

  assert.equal((await submit(stale)).message,'REVISION_CONFLICT');
  assert.equal((await API.drafts('preview','worship',sid)).length,1);
  assert.deepEqual(await read(),original);
  const replay=q=>scalar('select public.save_worship_service_v1($1)',[q]);
  const same=(p,d)=>{
    assert.equal(String(p.revision),d.revision);
    assert.equal(p.service.title,d.service.title);
    assert.deepEqual(p.service.source_ref,d.service.source_ref);
    assert.deepEqual(p.elements[0].config,d.elements[0].config);
    assert.equal(p.elements[0].title,d.elements[0].title);
    assert.deepEqual(p.elements[0].asset,original.elements[0].asset);
    assert.equal(p.elements[0].song_version_id,version);
    assert.equal(p.slides[0].id,slide);
    assert.equal(p.slides[0].body,'saved slide');
  };
  assert.equal(await APP.prepare('SELECT count(*) FROM worship_replay').first('count(*)'),2);
  await APP.prepare("UPDATE worship_replay SET sha256=lower(hex(zeroblob(32))) WHERE revision=2").run();
  await assert.rejects(recover(),assert.AssertionError);
  const raw=gunzipSync(Buffer.from(await APP.prepare('SELECT hex(payload) AS data FROM worship_replay WHERE revision=2').first('data'),'hex'));
  await APP.prepare('UPDATE worship_replay SET sha256=? WHERE revision=2').bind(createHash('sha256').update(raw).digest('hex')).run();
  const journal=await recover();
  assert.equal(journal.length,2);
  for(const {req,snapshot} of journal){
    await db.exec('begin');
    try{
      await replay(req);
      same(await read(),snapshot);
      await db.exec('commit');
    }catch(e){await db.exec('rollback');throw e}
    await replay(req);
    same(await read(),snapshot);
  }
  // The source RPC requires a document and a string revision. Keep malformed edits as drafts.
  const priorDrafts=(await API.drafts('preview','worship',sid)).length;
  const beforeInvalid=await API.read('worship',sid);
  const invalidEdits=[{document:undefined},{document:null},{document:[]},{expectedRevision:3},
    ...[{}, {sourceText:null}, {sourceText:123}, {sourceText:'',serviceId:randomUUID()},
      {sourceText:'',serviceDate:'bad'}, {sourceText:'',sourceRecords:{}},
      {sourceText:'',slides:[null]}, {sourceText:'',exceptions:[[]]}].map(document=>({document}))];
  for(const patch of invalidEdits){
    const invalid={...edit(3),...patch};
    assert.equal((await submit(invalid)).code,'22023');
    assert.deepEqual(await API.read('worship',sid),beforeInvalid);
    assert.equal(await APP.prepare('SELECT count(*) FROM worship_replay').first('count(*)'),2);
  }
  assert.equal((await API.drafts('preview','worship',sid)).length,priorDrafts+invalidEdits.length);
  const final=await read();
  await assert.rejects(replay(edit(2)),/REVISION_CONFLICT/);
  assert.deepEqual(await read(),final);
  console.log('PASS PostgreSQL -> D1 -> PostgreSQL v1/2/3, duplicate delivery, stale edit, conflict draft, document, media and slide links');
}finally{await mf.dispose();await db.close()}
