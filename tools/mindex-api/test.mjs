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
  const first = await call('/praise/versions?q=아침&limit=1');
  assert.equal(first.items.length,1);
  assert.ok(!('sections' in first.items[0]));
  const rest = await call('/praise/versions?q=아침&cursor='+first.nextCursor);
  assert.equal(rest.nextCursor,null);
  assert.equal(rest.items.length,2);
  await call('/praise/versions?q=새벽&cursor='+first.nextCursor,400);
  await call('/praise/versions?limit=0',400);
  const path = '/praise/versions/'+first.items[0].versionId;
  const record = await call(path);
  assert.equal(record.versionName,'Default');
  assert.equal(record.key,null);
  assert.deepEqual(record.form,['V1','C','C']);
  assert.match(record.sections[0].lyrics,/\n\n/);
  const songs=await call('/praise/songs?q=아침');
  assert.equal(songs.items.length,2);
  const songPath='/praise/songs/'+record.songId;
  const song=await call(songPath);
  const variants=await call(songPath+'/versions');
  assert.deepEqual(variants.items.map(v=>v.versionId),[record.versionId,rest.items[0].versionId]);
  assert.deepEqual(song.relatedSongIds,[rest.items[1].songId]);
  assert.equal((await call('/praise/songs?q=합창')).items[0].songId,song.songId);
  await call('/praise/songs?q=아침&cursor='+first.nextCursor,400);
  const legacy=await call('/praise/legacy-records/demo-piano');
  assert.deepEqual(legacy,{songId:record.songId,versionId:record.versionId});
  await call('/praise/legacy-records/unknown',404);
  const event=(await call('/calendar/events')).items[0];
  const setlist=await call('/worship/services/'+event.serviceId+'/setlist');
  assert.equal(setlist.items[0].versionId,record.versionId);
  assert.equal(setlist.items[1].versionId,null);
  assert.notDeepEqual(setlist.items[0].form,record.form);
  const asset=(await call(path+'/audio')).items[0];
  assert.deepEqual(await call('/audio/'+asset.audioId),asset);
  assert.equal((await call('/media/'+asset.mediaId)).mediaType,'audio/mp4');
  assert.ok((await call('/auth/me')).scopes.includes('catalog.read'));
  assert.equal((await call('/scripture/translations')).items.length,1);
  assert.equal((await call('/praise/versions/v_37')).sections.length,0);
  assert.equal((await call('/praise/versions/demo-retired',410)).replacementId,record.versionId);
  await call('/praise/versions/unknown',404);
  const [old] = (await call(path+'/scores')).items;
  const content = id=>'/scores/'+id+'/content';
  const xml = await call(content(old.scoreId));
  const input = {name:'새 편곡',musicXml:xml,expectedVersionRevision:record.revision,parentScoreId:null};
  const post = (key,body,status=201,target=path)=>call(target+'/scores',status,{
    method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(body)
  });
  const created = await post('create-01',input);
  assert.deepEqual(await post('create-01',input),created);
  assert.equal((await post('create-01',{...input,name:'다름'},409)).code,'REQUEST_ID_REUSED');
  assert.equal((await post('create-02',{...input,expectedVersionRevision:'6'},409)).code,'VERSION_CHANGED');
  const change={...input,parentScoreId:created.scoreId,musicXml:xml.replace('Piano','Organ')};
  const next=await post('update-01',change);
  assert.deepEqual(await post('update-01',change),next);
  assert.equal((await post('update-02',change,409)).code,'SCORE_CHANGED');
  assert.equal(await call(content(next.scoreId)),change.musicXml);
  assert.equal(await call(content(created.scoreId)),xml);
  await post('update-03',{...change,expectedVersionRevision:'3'},404,'/praise/versions/v_15');
  await post('create-03',{...input,lyrics:'x'},400);
  await post('create-04',{...input,musicXml:'x'.repeat(1048576)},413);
  await post('create-05',input,410,'/praise/versions/demo-retired');
  server.switchStorage('nested');
  assert.deepEqual(await call(path),record);
  assert.deepEqual(await call(songPath+'/versions'),variants);
  assert.deepEqual(await call('/praise/legacy-records/demo-piano'),legacy);
  assert.deepEqual(await post('update-01',change),next);
  assert.equal(await call(content(next.scoreId)),change.musicXml);
  assert.deepEqual(await call('/worship/services/w_1/setlist'),setlist);
  assert.equal((await call(path+'/scores')).items.length,3);
  assert.deepEqual((await call('/praise/versions/v_15/scores')).items,[]);
  await call(path,403,{headers:{Origin:'https://example.invalid'}});
  console.error('PASS search, identity, scoped attachment, replay, conflicts, preservation');
} finally {
  server.close();
}
