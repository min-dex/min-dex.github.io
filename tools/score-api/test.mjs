import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mockServer } from './mock.mjs';

const server = mockServer().listen(0,'127.0.0.1');
await once(server,'listening');
const base = 'http://127.0.0.1:'+server.address().port+'/v1';
async function call(path,status=200,options={}) {
  const r = await fetch(base+path,options);
  assert.equal(r.status,status,path);
  const type = r.headers.get('content-type');
  const body = type==='application/json' ? await r.json() : await r.text();
  if (process.argv.includes('--samples'))
    console.log(JSON.stringify({path,method:options.method||'GET',status,type,body}));
  return body;
}
try {
  const first = await call('/records?q=아침&limit=1');
  assert.equal(first.items.length,1);
  assert.ok(!('sections' in first.items[0]));
  const rest = await call('/records?q=아침&cursor='+first.nextCursor);
  assert.equal(rest.nextCursor,null);
  assert.equal(rest.items.length,2);
  await call('/records?q=새벽&cursor='+first.nextCursor,400);
  await call('/records?limit=0',400);
  const path = '/records/'+first.items[0].recordId;
  const record = await call(path);
  assert.equal(record.versionName,'Default');
  assert.equal(record.key,null);
  assert.deepEqual(record.form,['V1','C','C']);
  assert.match(record.sections[0].lyrics,/\n\n/);
  assert.deepEqual(record.sameSongIds,[rest.items[0].recordId]);
  assert.deepEqual(record.relatedIds,[rest.items[1].recordId]);
  assert.equal((await call('/records/demo-empty')).sections.length,0);
  assert.equal((await call('/records/demo-retired',410)).replacementId,record.recordId);
  await call('/records/unknown',404);
  const [old] = (await call(path+'/scores')).items;
  const content = id=>'/scores/'+id+'/content';
  const xml = await call(content(old.scoreId));
  const input = {name:'새 편곡',musicXml:xml,expectedRecordRevision:record.revision,parentScoreId:null};
  const post = (key,body,status=201,target=path)=>call(target+'/scores',status,{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(body)
  });
  const created = await post('create-01',input);
  assert.deepEqual(await post('create-01',input),created);
  assert.equal((await post('create-01',{...input,name:'다름'},409)).code,'REQUEST_ID_REUSED');
  assert.equal((await post('create-02',{...input,expectedRecordRevision:'6'},409)).code,'RECORD_CHANGED');
  const change={...input,parentScoreId:created.scoreId,musicXml:xml.replace('Piano','Organ')};
  const next=await post('update-01',change);
  assert.deepEqual(await post('update-01',change),next);
  assert.equal((await post('update-02',change,409)).code,'SCORE_CHANGED');
  assert.equal(await call(content(next.scoreId)),change.musicXml);
  assert.equal(await call(content(created.scoreId)),xml);
  await post('update-03',{...change,expectedRecordRevision:'3'},404,'/records/demo-choir');
  await post('create-03',{...input,lyrics:'x'},400);
  await post('create-04',{...input,musicXml:'x'.repeat(1048576)},413);
  await post('create-05',input,410,'/records/demo-retired');
  assert.deepEqual(await call(path),record);
  assert.equal((await call(path+'/scores')).items.length,3);
  assert.deepEqual((await call('/records/demo-choir/scores')).items,[]);
  await call(path,403,{headers:{Origin:'https://example.invalid'}});
  console.error('PASS search, identity, scoped attachment, replay, conflicts, preservation');
} finally {
  server.close();
}
