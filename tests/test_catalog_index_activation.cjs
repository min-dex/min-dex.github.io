const assert = require('node:assert/strict');
const api = require('../mindex.single-song.js');

function fixtureRecords(prefix, size) {
  return Array.from({length:size}, (_, i) => {
    const id = `SONG-${prefix}${String(i+1).padStart(prefix.startsWith('CONT') ? 4 : 3, '0')}-0001`;
    return {id, revision:1, metadata:{title:id}, content:{name:'원본', forms:[], text:'fixture'.repeat(900)}, relations:{same_song:[], related:[]}};
  });
}
const original = [...fixtureRecords('CONT-', 510), ...fixtureRecords('HYMN-N', 645), ...fixtureRecords('HYMN-T', 558)];
const clone = structuredClone;
function mock(records, {indexed=true, mode='', epoch='1'} = {}) {
  const status = {phase:'native', protocol:1, idFormat:'4-4-4-4', epoch, manifest:'current', recordCount:records.length};
  if (indexed) status.catalogIndex = 1;
  const byId = new Map(records.map(row => [row.id, row]));
  const calls = [], client = {calls, bytes:0, peak:0};
  let active = 0, activeSearch = 0, statuses = 0, started = 0;
  const held=[];
  client.firstWave=[];

  client.rpc = async (name, args) => {
    calls.push({name,args});
    const data = value => { client.bytes += Buffer.byteLength(JSON.stringify(value)); return {data:clone(value)}; };
    if (name === 'get_praise_storage_status_v1') {
      statuses++;
      return data({...status, manifest:mode === 'drift' && statuses > 1 ? 'later' : status.manifest});
    }
    if (name === 'get_praise_catalog_index_v1') {
      if (mode==='index-limit')return {status:429,error:{code:'limit'}};
      if (mode === 'missing-index') return {error:{code:'PGRST202'}};
      const entries = records.map(row => [row.id,row.revision]);
      if (mode === 'duplicate') entries[1] = entries[0];
      return data({epoch,manifest:status.manifest,entries,...(mode==='brief-missing'?{brief:1}:{})});
    }
    if (name==='get_praise_catalog_brief_v1' && mode==='brief-missing') return {error:{code:'PGRST202'}};
    if (name === 'get_praise_catalog_search_v1') {
      activeSearch++;
      started++;
      if(started<=5)client.firstWave.push(performance.now());
      client.searchPeak=Math.max(client.searchPeak||0,activeSearch);
      if (['stagger','timeout','late-timeout'].includes(mode) && started<=5) {
        if (started===5)held.splice(0).forEach(resolve=>resolve());
        else await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('optional workers did not start')),2000);
          held.push(()=>{clearTimeout(timer);resolve()});
        });
      }
      const late=mode==='late-timeout' && args.ids[0]===records[800].id && args.ids.length===200;
      await new Promise(resolve=>late?setTimeout(resolve,30):setImmediate(resolve));
      activeSearch--;
      if (mode==='offline')return {status:0,error:{code:''}};
      if (mode==='abort')throw Object.assign(Error('cancelled'),{name:'AbortError'});
      if (mode==='limited')return {status:429,error:{code:'limit'}};
      if (mode==='down')return {status:503,error:{code:'unavailable'}};
      if (args.ids[0]===records[0].id && (mode==='persistent' || (mode==='transient'&&!client.failed))) {
        client.failed=true;return {status:502,error:{code:'upstream'}};
      }
      if (late || (mode==='timeout' && args.ids.length>25)) return {error:{code:'57014'}};
      if (mode === 'incomplete') return data(args.ids.map(id=>({...byId.get(id),searchOnly:true,content:{}})));
      if (mode === 'old') return {error:{code:'PGRST202'}};
      return data(args.ids.map(id=>({...byId.get(id),searchOnly:true,content:{forms:[]}})));
    }
    if (name === 'get_praise_catalog_records_v1') {
      active++;
      client.peak = Math.max(client.peak, active);
      try {
        await new Promise(resolve => setImmediate(resolve));
        if (mode === 'timeout' && args.ids.length > 25) return {error:{code:'57014'}};
        const rows = args.ids.map(id => byId.get(id));
        if (mode === 'wrong-revision') rows[0] = {...rows[0],revision:99};
        return data(rows);
      } finally { active--; }
    }
    assert.equal(active, 0, 'fallback overlapped unfinished indexed workers');
    assert.equal(name, 'get_single_praise_catalog_page_v1');
    const rows = records.filter(row => !args.after_id || row.id > args.after_id).slice(0,args.page_size);
    return data({epoch,manifest:status.manifest,records:rows,after:rows.at(-1)?.id ?? null});
  };
  return client;
}
const byId = client => client.calls.filter(call => call.name === 'get_praise_catalog_records_v1').flatMap(call => call.args.ids);
(async () => {
  // Never substitute corrupt or stale mirror bytes for the authoritative index.
  const savedFetch = global.fetch;
  try {
    global.location = {origin:'https://min-dex.github.io'};
    let requests = 0;
    global.fetch = async (url,options) => {
      requests++;
      assert.equal(options.credentials,'omit');
      assert.equal(options.redirect,'error');
      return new Response('[]');
    };
    for (const manifest of ['12f09b83affc0a1d08748a82e364630e','later']) {
      const mirror = mock(fixtureRecords('CONT-',1906),{epoch:'3'});
      mirror.supabaseUrl = 'https://tdulobbnppmpiqqxbvqy.supabase.co';
      const rpc = mirror.rpc;
      mirror.rpc = async (name,args) => {
        const r = await rpc(name,args);
        if (r.data?.manifest) r.data.manifest = manifest;
        return r;
      };
      await api.loadActivation(mirror,{cacheScope:'public',searchOnly:true,catalogOnly:true});
      assert.equal(mirror.calls.filter(x=>x.name==='get_praise_catalog_index_v1').length,1);
      assert.equal(requests,1);
    }
  } finally {
    global.fetch = savedFetch;
    delete global.location;
  }
  const primed = mock(original);
  api.primeCatalog(primed);
  api.primeCatalog(primed);
  await Promise.resolve();
  assert.deepEqual(primed.calls.map(c=>c.name),['get_praise_storage_status_v1','get_praise_catalog_index_v1']);
  await api.loadActivation(primed,{persistent:true,cacheScope:'public',searchOnly:true,catalogOnly:true});
  const statuses = () => primed.calls.filter(c=>c.name==='get_praise_storage_status_v1').length;
  assert.equal(statuses(),2,'reuse initial request and retain final manifest check');
  await api.loadActivation(primed,{persistent:true,cacheScope:'public',searchOnly:true,catalogOnly:true});
  assert.equal(statuses(),3,'later activation requires fresh status');
  const moved = mock(original,{mode:'drift'});
  api.primeCatalog(moved);
  await assert.rejects(api.loadActivation(moved,{persistent:true,cacheScope:'public',searchOnly:true,catalogOnly:true}),/PRAISE_STORAGE_CHANGED/);
  const cold = mock(original), old = mock(original, {indexed:false});
  const [indexed, paged] = await Promise.all([api.loadActivation(cold), api.loadActivation(old)]);
  assert.deepEqual(indexed.records, paged.records);
  assert.deepEqual(byId(cold), original.map(row => row.id));
  assert.equal(cold.peak, 3);
  assert.equal(Math.max(...cold.calls.map(call => call.args?.ids?.length || 0)), 200);
  assert.equal(cold.calls.filter(call => call.args?.ids).length,Math.ceil(original.length/200));
  assert.ok(cold.bytes < old.bytes, 'index must recover more bytes than the range overlap');

  const search = mock(original,{mode:'stagger'});
  const [compact,complete,boot] = await Promise.all([api.loadActivation(search,{searchOnly:true}),api.loadActivation(search),
    api.loadActivation(search,{searchOnly:true,catalogOnly:true})]);
  assert.equal('records' in boot,false);
  const noBrief=mock(original,{mode:'brief-missing'});
  assert.deepEqual((await api.loadActivation(noBrief,{searchOnly:true})).records,compact.records);
  assert.ok(noBrief.calls.some(c=>c.name==='get_praise_catalog_brief_v1'));
  assert.notEqual(boot.repository,compact.repository);
  assert.deepEqual(boot.catalog.ids(),compact.records.map(r=>r.id));
  const expected=api.createCatalog(compact.records);
  for(const id of boot.catalog.ids())assert.deepEqual(boot.catalog.appSong(id),expected.appSong(id));
  const first=original[0].id, draft=boot.catalog.appSong(first);
  draft.versions[0].forms.push({name:'local'});
  draft.same_song_ids.push('local');
  draft.related_song_ids.push('local');
  draft.praise_types.push('local');
  assert.ok(!draft.versions[0].praise_types.includes('local'));
  draft.versions[0].praise_types.push('local-version');
  assert.ok(!draft.praise_types.includes('local-version'));
  boot.catalog.get(first).metadata.title='local';
  boot.status.epoch='local';
  assert.deepEqual(boot.catalog.appSong(first),expected.appSong(first));
  assert.deepEqual(compact.records[0],expected.get(first));
  const warmBoot=await api.loadActivation(search,{searchOnly:true,catalogOnly:true});
  assert.deepEqual(warmBoot.status,compact.status);
  assert.deepEqual(warmBoot.catalog.get(first),expected.get(first));
  assert.deepEqual(complete.records,original);
  assert.equal(search.calls.filter(c=>c.name==='get_praise_catalog_search_v1').length,Math.ceil(original.length/200));
  assert.ok(search.calls.every(c=>!c.args?.ids || c.args.ids.length<=200));
  assert.ok(compact.records.every(r=>r.searchOnly && !r.content.text));
  assert.throws(()=>api.recordForWrite(compact.records[0]),/FULL_SONG_REQUIRED/);
  const song = api.createCatalog(compact.records).appSong(original[0].id);
  assert.throws(()=>api.fromLegacySong(song,song.versions[0],song.id),/FULL_SONG_REQUIRED/);
  assert.equal(search.searchPeak,5);
  const tail=search.calls.filter(c=>c.name==='get_praise_catalog_search_v1').slice(-3);
  assert.deepEqual(tail.map(c=>c.args.ids.length),[171,171,171]);
  assert.ok(search.firstWave[1]-search.firstWave[0]>=20,'cold search must give the first preflight a head start');
  assert.ok(search.firstWave[3]-search.firstWave[2]>=30,'optional workers must not start in the first burst');
  const slow=mock(original,{mode:'stagger'}), now=Date.now;
  let time=0,inFlight=0,refillPeak=0,starts=0;
  const dispatch=slow.rpc;
  slow.rpc=async(name,args)=>{
    if(name!=='get_praise_catalog_search_v1')return dispatch(name,args);
    const refill=++starts>5;
    if(refill)refillPeak=Math.max(refillPeak,++inFlight);
    try {return await dispatch(name,args);}
    finally {time+=260;if(refill)inFlight--;}
  };
  try {
    Date.now=()=>time;
    assert.deepEqual((await api.loadActivation(slow,{searchOnly:true})).records,compact.records);
    assert.equal(refillPeak,3);
    const sizes=slow.calls.filter(c=>c.name==='get_praise_catalog_search_v1').map(c=>c.args.ids.length);
    assert.equal(sizes.length,Math.ceil(original.length/200));
    assert.deepEqual(sizes.slice(-3),[171,171,171]);
  } finally {Date.now=now;}
  const transient=mock(original,{mode:'transient'});
  assert.deepEqual((await api.loadActivation(transient,{searchOnly:true})).records,compact.records);
  const batches=transient.calls.filter(c=>c.args?.ids);
  assert.equal(batches.length,Math.ceil(original.length/200)+1);
  assert.deepEqual(batches.at(-1).args.ids,batches[0].args.ids);
  for (const mode of ['limited','persistent','down','index-limit','offline','abort']) {
    const failed=mock(original,{mode});
    await assert.rejects(api.loadActivation(failed,{searchOnly:true}),/찬양 목록/);
    assert.ok(!failed.calls.some(c=>['get_single_praise_catalog_page_v1','get_praise_catalog_records_v1'].includes(c.name)));
    assert.ok(failed.calls.filter(c=>c.args?.ids).length <= (mode==='persistent'?Math.ceil(original.length/200)+1:mode==='down'?7:mode==='index-limit'?0:5));
  }
  const legacy=mock(original,{mode:'old'});
  assert.deepEqual((await api.loadActivation(legacy,{searchOnly:true})).records,original);
  assert.ok(legacy.peak<=3);
  assert.equal(byId(legacy).length,original.length);
  for (const mode of ['timeout','late-timeout']) {
    const retry=mock(original,{mode});
    assert.deepEqual((await api.loadActivation(retry,{searchOnly:true})).records,compact.records);
    const sizes=retry.calls.filter(c=>c.args?.ids).map(c=>c.args.ids.length);
    assert.equal(retry.searchPeak,5);
    assert.ok(sizes.includes(50));
    if(mode==='timeout')assert.equal(sizes.filter(n=>n===200).length,5);
    assert.ok(!retry.calls.some(c=>c.name==='get_single_praise_catalog_page_v1'));
  }

  assert.deepEqual((await api.loadActivation(mock(original,{mode:'incomplete'}),{searchOnly:true})).records,original);
  const cache=new Map();
  global.MindexCatalogCache={
    read:async (_client,_status,{scope})=>cache.get(scope),
    write:async (_client,prepared,{scope})=>cache.set(scope,clone({records:prepared.records,status:prepared.status})),
    remove:async (_client,{scope})=>cache.delete(scope)
  };
  const options={persistent:true,cacheScope:'public',searchOnly:true};
  const savedCache=global.MindexCatalogCache;
  for(const [label,probe,scope,expected] of [
    ['confirmed empty',async()=>true,'public',0],
    ['present',async()=>false,'public',2],
    ['listing failed',async()=>{throw Error('unavailable')},'public',2],
    ['listing pending',()=>new Promise(()=>{}),'public',2],
    ['private scope',async()=>true,'account',2]
  ]){
    let reads=0, probes=0;
    global.MindexCatalogCache={
      isCold:()=>{ probes++; return probe(); },
      read:async()=>{ reads++; return null; },
      write:async()=>{},remove:async()=>{}
    };
    const client=mock(original);
    const rpc=client.rpc;
    client.rpc=async(name,args)=>{
      if(name==='get_praise_storage_status_v1')await new Promise(resolve=>setImmediate(resolve));
      return rpc(name,args);
    };
    const watchdog=setTimeout(()=>{throw Error('blocked on '+label)},5000);
    try {
      const result=await api.loadActivation(client,{...options,cacheScope:scope});
      assert.deepEqual(result.records,compact.records,label);
      assert.equal(reads,expected,label);
      assert.equal(probes,scope==='public'?1:0,label);
      assert.equal(client.calls.filter(c=>c.name==='get_praise_storage_status_v1').length,2,label);
    } finally { clearTimeout(watchdog); }
  }
  global.MindexCatalogCache=savedCache;
  await api.loadActivation(mock(original),options);
  assert.equal(cache.size,1);
  assert.ok(!cache.has('public'),'search data leaked into the full catalog scope');
  const warm=mock(original);
  const reopened=await api.loadActivation(warm,options);
  assert.equal(warm.calls.length,1);
  assert.deepEqual(reopened.records,compact.records);
  assert.deepEqual((await api.loadActivation(warm,{...options,searchOnly:false})).records,original);
  delete global.MindexCatalogCache;
  const base = api.createCatalog(compact.records);
  const edited = clone(original[0]);
  edited.revision++;
  const updated = base.withRecords([edited]);
  edited.metadata.title = 'late edit';
  updated.get(original[1].id).metadata.title = 'detached';
  updated.appSong(original[1].id).versions[0].forms.push({lyrics:'detached'});
  assert.equal(base.get(original[0].id).revision,1);
  assert.equal(updated.get(original[0].id).metadata.title, original[0].id);
  assert.equal(updated.get(original[1].id).metadata.title, original[1].id);
  assert.deepEqual(base.get(original[1].id).content.forms,[]);
  assert.equal(updated.withRecords([original[0]]).get(original[0].id).revision,2);
  assert.ok(!updated.withRecords([{...compact.records[0],revision:2}]).get(original[0].id).searchOnly);
  assert.throws(()=>updated.withRecords([{...original[0],revision:null}]),/SONG_REVISION_MISSING/);
  assert.throws(()=>updated.withRecords([], [original[0].id]).get(original[0].id),/MISSING/);
  const changed = clone(original.slice(1));
  changed[0].revision++;
  changed[0].content.text = '바뀐 원문';
  changed.push(...fixtureRecords('HYMN-T', 1).map(row => ({...row,id:'SONG-HYMN-T558-0002'})));
  let saved = {status:{...indexed.status,manifest:'previous'},records:indexed.records};
  global.MindexCatalogCache = {
    read: async (client,status,options) => { assert.equal(options.allowPrevious,true); return saved; },
    write: async (client,prepared) => { saved = clone({status:prepared.status,records:prepared.records}); },
    remove: async () => {},
  };
  const delta = mock(changed);
  const result = await api.loadActivation(delta,{persistent:true});
  assert.deepEqual(result.records, changed);
  assert.deepEqual(byId(delta), [changed[0].id, changed.at(-1).id]);
  assert.equal(delta.calls.length, 4);
  assert.equal(saved.status.manifest, 'current');
  for (const mode of ['missing-index','duplicate','wrong-revision','timeout']) {
    const client = mock(original,{mode});
    assert.deepEqual((await api.loadActivation(client)).records,original);
    assert.ok(client.peak <= 3);
    if (mode === 'timeout') {
      const sizes = client.calls.flatMap(call => call.args?.ids ? [call.args.ids.length] : []);
      assert.ok(sizes.includes(25));
      assert.equal(sizes.filter(size => size === 200).length, 3, 'no fresh 200-record requests after the first wave times out');
      assert.ok(sizes.slice(sizes.indexOf(25)).every(size => size <= 25));
    }
    else assert.ok(client.calls.some(call => call.name === 'get_single_praise_catalog_page_v1'));
  }
  await assert.rejects(api.loadActivation(mock(original,{mode:'drift'})), /PRAISE_STORAGE_CHANGED/);
  console.log(JSON.stringify({result:'PASS',records:original.length,changed:byId(delta).length,coldBytes:{paged:old.bytes,indexed:cold.bytes},deltaBytes:delta.bytes}));
})().catch(error => { console.error(error); process.exitCode=1; });
