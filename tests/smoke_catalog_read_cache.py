"""Real IndexedDB, synthetic catalogs and blocked external requests only."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
FIXTURE='''()=>{
 window.fixtureRecords=Array.from({length:4},(_,i)=>({id:'SONG-CONT-000'+(i+1)+'-0001',revision:1,metadata:{title:'fixture '+i},content:{name:'기본',forms:[{id:'v',lyrics:'원문\\n둘째 줄'}]},relations:{same_song:[],related:[]}}));
 window.fixtureStatus={protocol:1,idFormat:'4-4-4-4',phase:'native',epoch:'1',manifest:'read-cache-fixture',recordCount:4};
 window.fixtureClient=(url='https://cache-fixture.invalid',key='fixture-public',status=fixtureStatus)=>{
  const calls=[];return {supabaseUrl:url,supabaseKey:key,calls,rpc:async(name,args)=>{
   calls.push(name);if(name==='get_praise_storage_status_v1')return {data:structuredClone(status)};
   const rows=fixtureRecords.filter(r=>!args.after_id||r.id>args.after_id).slice(0,args.page_size);
   return {data:{records:structuredClone(rows),after:rows.at(-1)?.id??null,epoch:status.epoch,manifest:status.manifest}};
  }};
 };
 window.checkCache=(ok,message)=>{if(!ok)throw Error(message)};
}'''
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   b=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=b.new_page();page.route('**/*supabase*/**',lambda r:r.abort());page.goto(url)
   page.wait_for_function("typeof ensureSingleSongActivation==='function'&&!document.body.classList.contains('ui-booting')")
   page.evaluate(FIXTURE)
   page.evaluate('''async()=>{
    if(indexedDB.databases)checkCache(await MindexCatalogCache.isCold(),'fresh database expected');
    const c=fixtureClient(),prepared=await MindexSingleSong.loadActivation(c,{persistent:true});
    checkCache(c.calls.length===3,'initial catalog must come from server');
    await MindexCatalogCache.write(c,prepared);
    checkCache(!await MindexCatalogCache.isCold(),'existing database skipped');
    const copy=await MindexCatalogCache.read(c,fixtureStatus);checkCache(copy&&JSON.stringify(copy.records)===JSON.stringify(fixtureRecords),'IDB roundtrip changed source');
    copy.records[0].metadata.title='edited';checkCache((await MindexCatalogCache.read(c,fixtureStatus)).records[0].metadata.title==='fixture 0','cached records shared');
    checkCache(!await MindexCatalogCache.read(fixtureClient('https://other-project.invalid'),fixtureStatus),'project leaked');
    checkCache(!await MindexCatalogCache.read(fixtureClient(undefined,'different-key'),fixtureStatus),'connection key leaked');
    checkCache(!await MindexCatalogCache.read(c,{...fixtureStatus,manifest:'changed'}),'stale manifest trusted');
   }''')
   page.reload();page.wait_for_function("typeof ensureSingleSongActivation==='function'&&!document.body.classList.contains('ui-booting')");page.evaluate(FIXTURE)
   result=page.evaluate('''async()=>{
    const c=fixtureClient(),prepared=await MindexSingleSong.loadActivation(c,{persistent:true});
    checkCache(c.calls.length===1&&prepared.fromReadCache,'reload redownloaded unchanged catalog');
    checkCache(JSON.stringify(prepared.records)===JSON.stringify(fixtureRecords),'reload source changed');
    if(singleSongActivationPending)await singleSongActivationPending.promise.catch(()=>{});
    state.client=fixtureClient();state.config.authRequired=false;state.singleSongRepository=null;state.singleSongCatalog=null;
    state.forms=[{id:'draft',lyrics:'미저장 원문'}];state.dirty.forms=true;
    const before=JSON.stringify([state.forms,state.presenter,state.serviceMusic]);let blocked=false;
    try{await ensureSingleSongActivation()}catch{blocked=true}
    checkCache(blocked&&JSON.stringify([state.forms,state.presenter,state.serviceMusic])===before&&!state.singleSongRepository,'cache replaced dirty editor/transport');
    state.dirty={};state.client=fixtureClient();state.config.authRequired=true;state.auth.user={id:'account-a'};
    await ensureSingleSongActivation();checkCache(state.client.calls.length===3,'first account-scoped read skipped authoritative catalog');
    await MindexCatalogCache.write(state.client,{status:fixtureStatus,records:fixtureRecords},{scope:'account:account-a'});
    state.singleSongRepository=null;state.singleSongCatalog=null;state.client=fixtureClient();
    await ensureSingleSongActivation();checkCache(state.client.calls.length===1,'authenticated reload redownloaded unchanged catalog');
    checkCache(!await MindexCatalogCache.read(state.client,fixtureStatus,{scope:'account:account-b'}),'account cache leaked');
    // Accidental payload corruption must fail checksum and fall back to RPC.
    await new Promise((resolve,reject)=>{const req=indexedDB.open('mindex-native-read-cache-v1',1);req.onerror=reject;req.onsuccess=()=>{
     const db=req.result,tx=db.transaction('snapshots','readwrite'),store=tx.objectStore('snapshots'),cursor=store.openCursor();
     cursor.onsuccess=()=>{const v=cursor.result;if(!v)return;if(v.value.signature.includes('read-cache-fixture')){const entry=v.value;entry.body+=' ';v.update(entry);}v.continue()};
     tx.oncomplete=()=>{db.close();resolve()};tx.onerror=reject;
    }});
    const recovered=fixtureClient();await MindexSingleSong.loadActivation(recovered,{persistent:true});checkCache(recovered.calls.length===3,'corruption was installed');
    // A changed revision index can use a verified previous disk snapshot across clients.
    const deltaClient=fixtureClient('https://delta-fixture.invalid');
    await MindexCatalogCache.write(deltaClient,{status:fixtureStatus,records:fixtureRecords});
    const updated=structuredClone(fixtureRecords.slice(1));
    updated[0].revision=2;
    updated[0].content.forms[0].lyrics='변경된 원문';
    const latest={...fixtureStatus,manifest:'delta-latest',recordCount:updated.length,catalogIndex:1};
    const downloaded=[];
    deltaClient.rpc=async(name,args)=>{
      if(name==='get_praise_storage_status_v1')return {data:latest};
      if(name==='get_praise_catalog_index_v1')return {data:{epoch:latest.epoch,manifest:latest.manifest,entries:updated.map(row=>[row.id,row.revision])}};
      if(name==='get_praise_catalog_records_v1'){
        downloaded.push(...args.ids);
        return {data:structuredClone(updated.filter(row=>args.ids.includes(row.id)))};
      }
      throw Error('unexpected full catalog download');
    };
    const delta=await MindexSingleSong.loadActivation(deltaClient,{persistent:true});
    checkCache(JSON.stringify(delta.records)===JSON.stringify(updated)&&downloaded.join()===updated[0].id,'revision index did not preserve source and fetch only changed record');
    checkCache(!await MindexCatalogCache.read(deltaClient,{...latest,epoch:'2'},{allowPrevious:true}),'old epoch snapshot reused');
    // A blocked/quota-denied browser cache cannot stop authoritative reads.
    const descriptor=Object.getOwnPropertyDescriptor(window,'indexedDB');
    Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(){throw Error('fixture denied')}}});
    try{const disabled=fixtureClient('https://denied.invalid');await MindexSingleSong.loadActivation(disabled,{persistent:true});checkCache(disabled.calls.length===3,'storage failure stopped server reads')}
    finally{if(descriptor)Object.defineProperty(window,'indexedDB',descriptor);else delete window.indexedDB}
    const savedDescriptor=Object.getOwnPropertyDescriptor(window,'indexedDB');
    Object.defineProperty(window,'indexedDB',{configurable:true,value:{open(){return {}}}});
    try{
     const bounded=await Promise.race([MindexCatalogCache.read(fixtureClient('https://blocked.invalid'),fixtureStatus).then(v=>v===null),new Promise(resolve=>setTimeout(()=>resolve(false),1000))]);
     checkCache(bounded,'blocked IndexedDB stalled activation');
    }finally{if(savedDescriptor)Object.defineProperty(window,'indexedDB',savedDescriptor);else delete window.indexedDB}
    // Exercise the chunk boundaries, including the short last chunk.
    const bulk=fixtureClient('https://bulk-cache.invalid');
    const many=Array.from({length:1905},(_,i)=>({id:i,content:{title:'큰 목록 '+i,forms:['a','b',null]}}));
    const largeStatus={...fixtureStatus,recordCount:many.length,manifest:'bulk'};
    checkCache(await MindexCatalogCache.write(bulk,{status:largeStatus,records:many},{defer:true}),'chunk write failed');
    const roundtrip=await MindexCatalogCache.read(bulk,largeStatus);
    checkCache(JSON.stringify(roundtrip.records)===JSON.stringify(many),'chunk order/content changed');
    // Force a yield after the first chunk; a newer revision must win mid-encode.
    const nowDesc=Object.getOwnPropertyDescriptor(performance,'now');
    const schedDesc=Object.getOwnPropertyDescriptor(window,'scheduler');
    let clock=0,paused,unblock;
    const reached=new Promise(resolve=>{paused=resolve});
    const resume=new Promise(resolve=>{unblock=resolve});
    try {
     Object.defineProperty(performance,'now',{configurable:true,value:()=>clock+=5});
     Object.defineProperty(window,'scheduler',{configurable:true,value:{yield:()=>{paused(true);return resume}}});
     const pending=MindexCatalogCache.write(bulk,{status:largeStatus,records:many},{defer:true});
     checkCache(await Promise.race([reached,new Promise(resolve=>setTimeout(()=>resolve(false),2000))]),'no yield during encoding');
     checkCache(await MindexCatalogCache.write(bulk,{status:fixtureStatus,records:fixtureRecords}),'replacement failed');
     unblock();
     checkCache(!await pending,'stale chunked write committed');
     checkCache((await MindexCatalogCache.read(bulk,fixtureStatus)).records.length===4,'replacement lost');
    }finally{
     unblock();
     if(nowDesc)Object.defineProperty(performance,'now',nowDesc);else delete performance.now;
     if(schedDesc)Object.defineProperty(window,'scheduler',schedDesc);else delete window.scheduler;
    }
    // A queued first-paint write cannot resurrect a removed or replaced snapshot.
    const raf=window.requestAnimationFrame,held=[];
    window.requestAnimationFrame=callback=>{held.push(callback);return 0};
    try {
      for(const replace of [false,true]){
        const test=fixtureClient('https://paint-'+Number(replace)+'.invalid');
        const pending=MindexCatalogCache.write(test,{status:fixtureStatus,records:fixtureRecords},{defer:true});
        const deadline=Date.now()+1500;
        while(!held.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,5));
        checkCache(held.length===1,'first-paint write not deferred');
        held.shift()();
        checkCache(held.length===1,'cache ran before next paint');
        const newer=structuredClone(fixtureRecords);newer[0].metadata.title='newer';
        if(replace)await MindexCatalogCache.write(test,{status:fixtureStatus,records:newer});
        else await MindexCatalogCache.remove(test);
        held.shift()();
        checkCache(!await pending,'stale deferred write committed');
        const result=await MindexCatalogCache.read(test,fixtureStatus);
        checkCache(replace?result?.records[0].metadata.title==='newer':!result,'late cache overwrote newer state');
      }
    }finally{window.requestAnimationFrame=raf}
    // Removal during hashing wins over a pending write (no cache resurrection).
    const race=fixtureClient('https://race.invalid'),original=crypto.subtle.digest;let release;
    crypto.subtle.digest=function(algorithm,bytes){
     if(new TextDecoder().decode(bytes).includes('"title":"race-marker"'))return new Promise(resolve=>{release=()=>original.call(crypto.subtle,algorithm,bytes).then(resolve)});
     return original.call(crypto.subtle,algorithm,bytes);
    };
    try{
     const raceRecords=structuredClone(fixtureRecords);raceRecords[0].metadata.title='race-marker';
     const pending=MindexCatalogCache.write(race,{status:fixtureStatus,records:raceRecords});
     const deadline=Date.now()+2000;while(!release&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
     checkCache(release,'hash race not reached');await MindexCatalogCache.remove(race);release();
     checkCache(!await pending&&!await MindexCatalogCache.read(race,fixtureStatus),'removed cache resurrected');
    }finally{crypto.subtle.digest=original}
    return 'PASS real IDB reload, fresh manifest/project/key guards, checksum fallback, storage failure/timeout, write/remove race and draft/auth/transport preservation';
   }''')
   page.evaluate('''async()=>{
    for(const [brief,boot] of [[0,false],[1,false],[1,true]]){
    const cache=window.MindexCatalogCache;
    if(boot){
     window.MINDEX_LOCAL_CATALOG_BOOT=true;
     window.MindexCatalogCache={...cache,isCold:async()=>true};
    }
    const ids=Array.from({length:1905},(_,i)=>'SONG-CONT-'+String(i+1).padStart(4,'0')+'-0001');
    const status={...fixtureStatus,catalogIndex:1,recordCount:ids.length,manifest:'cold1905'};
    const searchName=brief?'get_praise_catalog_brief_v1':'get_praise_catalog_search_v1';
    const calls=[],client={rpc:async(name,args)=>{
     calls.push(name);
     if(name==='get_praise_storage_status_v1')return {data:status};
     if(name==='get_praise_catalog_boot_v1')return {data:{status,index:{...status,brief,entries:ids.map(id=>[id,1])}}};
     if(name==='get_praise_catalog_index_v1')return {data:{...status,brief,entries:ids.map(id=>[id,1])}};
     if(name==='get_single_praise_records_v1'){
      checkCache(args.ids.length===1&&args.ids[0]===ids[0],'unrelated detail');
      return {data:[{id:ids[0],revision:1,metadata:{title:'목록'},content:{forms:[],audio_set:{starts:[0,1]}},provenance:{full:true}}]};
     }
     if(brief&&name===searchName)return {data:args.ids.map(id=>[id,1,
      ['목록',null,null,null,null,null,{composer:'테스트작곡'},null],null,null,[],
      ['기본',null,null,null,null,null,null,null],
      {audioUrl:'https://example.invalid/test.mp3',audioFingerprint:'fixture',duration:30},
      [['stable','Verse',1,'','Verse 1','첫소절 테스트가사 중간검색','reviewed']]])};
     checkCache(name==='get_praise_catalog_search_v1'&&args.ids.length<=200,'unexpected cold search');
     return {data:args.ids.map(id=>({id,revision:1,searchOnly:true,metadata:{title:id},content:{forms:[]}}))};
    }};
    const options={catalogOnly:true,searchOnly:true,persistent:boot,cacheScope:'public'};
    const {catalog}=await MindexSingleSong.loadActivation(client,options);
    checkCache(JSON.stringify(catalog.ids())===JSON.stringify(ids),'search order changed');
    checkCache(calls.filter(n=>n===searchName).length===10&&calls.length===(boot?12:13),'cold request count');
    if(boot){
     checkCache(calls[0]==='get_praise_catalog_boot_v1'&&calls.at(-1)==='get_praise_storage_status_v1','cold fences');
     window.MindexCatalogCache=cache;
    }
    calls.length=0;
    await MindexSingleSong.loadActivation(client,options);
    checkCache(calls.length===1&&calls[0]==='get_praise_storage_status_v1','warm search downloaded bodies');
    if(boot){
     const again=[];
     await MindexSingleSong.loadActivation({rpc:async(name,args)=>{again.push(name);return client.rpc(name,args)}},options);
     checkCache(again[0]==='get_praise_storage_status_v1'&&!again.includes('get_praise_catalog_boot_v1'),'existing DB requested cold index');
     delete window.MINDEX_LOCAL_CATALOG_BOOT;
    }
    if(brief){
     const song=catalog.appSong(ids[0]),v=song.versions[0];
     checkCache(song._searchOnly&&versionHasAudio(v)&&!v.audio_set.starts&&v.forms[0].id==='stable','brief media or form identity');
     for(const text of ['테스트작곡','첫소절','중간검색'])checkCache(getSongSearchMatch(song,getSearchTokens(text)),text);
     state.client=client;state.singleSongClient=client;state.singleSongCatalog=catalog;
     state.singleSongRepository=MindexSingleSong.createRpcRepository(client);state.songs=[song];
     state.dirtyServiceElementIds=new Map();
     const item={id:'pick',song_id:ids[0]};
     markServiceElementDirty('fixture',item);markServiceElementDirty('fixture',item);
     await Promise.resolve();
     await linkedSongLoadPromises.get(ids[0]);
     checkCache(calls.filter(n=>n==='get_single_praise_records_v1').length===1,'duplicate detail reads');
     checkCache(!state.songs[0]._searchOnly&&state.songs[0].versions[0].audio_set.starts.length===2,'audio timing not hydrated');
    }
    }
   }''')
   page.evaluate('''async()=>{
    const records=fixtureRecords.map((r,i)=>({...r,searchOnly:true,
      metadata:{title:'노래 '+i,metadata:{composer:'작곡가 '+i}},
      content:{...r.content,forms:i===2?[]:[{id:'part'+i,label:'Verse 1',lyrics:'같은가사 '+i},{id:'partB',lyrics:'뒷부분'}]}}));
    for(let i=5;i<=401;i++)records.push({...fixtureRecords[0],id:'SONG-CONT-'+String(i).padStart(4,'0')+'-0001',searchOnly:true});
    const indexed={...fixtureStatus,catalogIndex:1,recordCount:records.length};
    async function load(mode) {
     const calls=[];
     const client={rpc:async(name,args)=>{
      calls.push(name);
      if(name==='get_praise_storage_status_v1')return {data:indexed};
      if(name==='get_praise_catalog_index_v1')return {data:{...indexed,searchColumns:mode?1:0,entries:records.map(r=>[r.id,r.revision])}};
      const batch=records.filter(r=>args.ids.includes(r.id));
      if(name==='get_praise_catalog_search_v1')return {data:structuredClone(batch)};
      checkCache(name==='get_praise_catalog_columns_v1','unexpected columns fallback');
      if(mode===2)return {error:{code:'PGRST202'}};
      const forms=batch.map(r=>r.content.forms);
      return {data:structuredClone([batch.map(({metadata,content,...r})=>r),batch.map(r=>r.metadata),
       batch.map(({content:{forms,...c}})=>c),forms.map(a=>a.map(({id,lyrics,...f})=>f)),
       forms.map(a=>a.map(f=>f.id)),forms.map(a=>a.map(f=>f.lyrics))])};
     }};
     const {catalog}=await MindexSingleSong.loadActivation(client,{searchOnly:true,catalogOnly:true});
     checkCache(calls.length===6+calls.filter(n=>mode===2&&n==='get_praise_catalog_columns_v1').length,'unexpected search request count');
     checkCache(calls.includes('get_praise_catalog_columns_v1')===!!mode,'index feature detection');
     const songs=catalog.ids().map(id=>catalog.appSong(id));
     checkCache(songs[0].versions[0].forms[0].id==='part0'&&songs[2].versions[0].forms.length===0,'part mapping');
     return ['노래','작곡가','같은가사','뒷부분','없는말'].map(text=>{
      const tokens=getSearchTokens(text);
      return songs.map(song=>[song.id,getSongSearchMatch(song,tokens)]).filter(entry=>entry[1]);
     });
    }
    const reference=await load(0);
    checkCache(reference.map(rows=>rows.length).join(',')==='4,4,3,3,0','unexpected reference results');
    for(const mode of [1,2])checkCache(JSON.stringify(await load(mode))===JSON.stringify(reference),'search results or ranking changed');
   }''')
   page.evaluate('''async()=>{
    state.module='home';state.config.authRequired=false;state.connectionError='';
    state.singleSongRepository=state.singleSongCatalog=state.singleSongClient=null;
    state.songs=[];state.forms=[];state.selectedSongId=null;clearDirtyState();
    songCatalogLoaded=songCatalogSummaryLoaded=false;
    globalPraiseSearchError='';
    globalThis.MINDEX_SINGLE_SONG_BOOTSTRAP_READY=true;
    const client=fixtureClient('https://earlysearch.invalid');
    state.client=client;
    let release;
    const gate=new Promise(resolve=>release=resolve);
    const read=client.rpc;
    client.rpc=async(name,args)=>{
      if(name==='get_single_praise_catalog_page_v1')await gate;
      return read(name,args);
    };
    const startup=ensureSingleSongActivation();
    for(const value of ['fixture 0','fixture 2']){
      refs.searchInput.value=value;
      refs.searchInput.dispatchEvent(new Event('input',{bubbles:true}));
      renderSearchResultsForCurrentModule();
      checkCache(refs.detailPane.querySelector('.home-search-head strong')?.textContent===value,'stale home search');
      checkCache(!refs.detailPane.textContent.includes('검색 결과 없음'),'premature no results');
      await Promise.resolve();
    }
    checkCache(globalPraiseSearchLoad,'search did not join activation');
    release();
    await startup;await globalPraiseSearchLoad;
    checkCache(state.search==='fixture 2'&&refs.searchInput.value==='fixture 2','lost latest query');
    checkCache(refs.songList.querySelector('[data-global-song-id]')?.dataset.globalSongId===fixtureRecords[2].id,'missing latest result');
    checkCache(refs.detailPane.querySelector('[data-global-song-id]')?.dataset.globalSongId===fixtureRecords[2].id,'missing home result');
    checkCache(client.calls.length===3,'duplicate lookup during activation '+client.calls.join(','));
   }''')
   print(engine,result,flush=True);b.close()
finally:server.shutdown()
