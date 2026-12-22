"""Offline root navigation, shared verse wrapping and explicit detail destinations."""
import os,tempfile
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1280,'height':800})
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url.rsplit('/',1)[0]+'/') else r.abort())
   page.goto(url+'?mindexSmokeRaw=1')
   page.wait_for_function("typeof handleNavigationRailClick==='function'&&!document.body.classList.contains('ui-booting')")
   assert page.evaluate('''()=>{
    const original=window.MINDEX_SERVER_STORAGE, writes=[];
    const session={module:'home',praiseFilter:'all',scriptureFilter:'all',serviceFilter:'all',
     selectedSongId:null,selectedVersionId:null,selectedScriptureId:null,selectedBookCode:null,
     selectedBibleTranslationId:null,selectedBibleChapter:1,bibleCopyReference:true};
    const previous=Object.fromEntries(Object.keys(session).map(k=>[k,state[k]]));
    try {
     window.MINDEX_SERVER_STORAGE={
      canSkipEmptyWrite:(scope,key)=>scope==='session'&&!writes.some(([k])=>k===key),
      queue:(scope,key,value)=>{writes.push([key,value]);return true}
     };
     Object.assign(state,session);persistUiState();
     if(writes.length)return false;
     state.module='praise';state.selectedSongId='fixture';persistUiState();
     Object.assign(state,session);persistUiState();
     return JSON.stringify(writes)===JSON.stringify([[STORAGE.module,'praise'],[STORAGE.selectedSongId,'fixture'],
       [STORAGE.module,'home'],[STORAGE.selectedSongId,null]]);
    } finally {window.MINDEX_SERVER_STORAGE=original;Object.assign(state,previous)}
   }''')
   page.evaluate('''()=>{
    globalThis.MINDEX_SINGLE_SONG_BOOTSTRAP_READY=false;
    state.client={};state.connectionError='';state.serviceError='';state.serviceTypes=[{id:'sunday-main',name:'주일예배 [3부]'}];state.services=[];
    state.scriptures=[{id:'fixture',title:'Fixture',text:'Original'}];state.scripturesLoaded=true;state.scriptureBooks=[{code:'GEN',koreanName:'창세기',englishName:'Genesis'}];
    state.bibleTranslations=[{id:'fixture',name:'개역개정'}];state.selectedBibleTranslationId='fixture';
    state.songs=[];songCatalogLoaded=true;state.calendarLoaded=true;state.calendarData=[{date:'2026-10-25',liturgical:'Fixture'}];
    state.referenceLinksLoaded=true;state.referenceLinks=[];state.uiVerses={};
    window.fixtureOriginalRecords=JSON.stringify([state.services,state.scriptures,state.songs,state.calendarData]);
    window.fixtureTransport=JSON.stringify([state.presenter,state.serviceMusic]);
    clearDirtyState();render();
   }''')
   page.evaluate("()=>{state.module='home';state.selectedServiceTypeId=null;state.search='';render()}")
   assert page.locator('.home-module').count()==5
   page.evaluate("""() => {
    const nodes = [...document.querySelectorAll('.home-module')];
    const headings = [...document.querySelectorAll('.sidebar .service-sidebar-head')];
    const edge = document.querySelector('.app-shell'), lane = document.querySelector('.primary-switcher');
    const theme = document.body.dataset.theme;
    try {
     for (const value of ['light','dark']) {
      document.body.dataset.theme = value;
      const line = getComputedStyle(edge, '::after');
      if (line.width !== '1px' || nodes.some(card => {
        const style = getComputedStyle(card);
        return style.borderTopWidth !== '1px' || style.borderTopColor !== line.backgroundColor;
      })) throw Error('Home card and panel strokes differ in '+value);
      if (!headings.length || headings.some(node => getComputedStyle(node).borderBottomWidth !== '0px'))
        throw Error('Sidebar headings must be separated by spacing');
      if (getComputedStyle(lane).boxShadow !== 'none') throw Error('Empty tab lane has a stroke');
     }
    } finally { document.body.dataset.theme = theme; }
   }""")
   assert page.locator('.home-next,.home-prep-outline,.service-week-board,.empty-verse').count()==0
   assert 'Ministry Index' in page.locator('.home-start').inner_text()
   assert page.locator('.home-start > .home-overview + .home-recent').count()==1
   assert '전체 현황' not in page.locator('.home-start').inner_text()
   assert page.locator('.home-module-value').first.text_content().strip()=='0회이번 주'
   assert '같은 곡 기준' not in page.locator('.home-start').inner_text()
   # Home cards can show detached rows before song activation, without adopting them.
   page.evaluate("""async()=>{
    const original=[fetchCachedSupabasePaged,fetchWorshipServiceListRows,state.serviceTypes,state.services];
    const api=MINDEX_SERVICE_ENTRY;
    const select=selectService,atomic=worshipAtomicClient,opened=[];
    selectService=id=>opened.push(id);worshipAtomicClient=async()=>({});
    let ticket;
    try {
      state.serviceTypes=[];state.services=[];renderHomeStart();
      const button=document.querySelector('[data-home-module="service"]');
      button.focus();
      const rows=['children','young-adult'].map((id,i)=>({id:'test'+i,service_type_id:id,service_date:toLocalDateStr(new Date())}));
      rows.push({...rows[0],id:'absent',source_ref:{no_gathering:true}});
      const types=[{id:'children',display_name:'테스트 어린이'},{id:'young-adult',display_name:'테스트 청년'}];
      fetchCachedSupabasePaged=async()=>types;
      fetchWorshipServiceListRows=async()=>rows;
      ticket=api.prepareInitialReads();
      await new Promise(resolve=>setTimeout(resolve,0));
      const summary=()=>Array.from(document.querySelectorAll('.home-module')).slice(0,2).map(el=>el.textContent.trim()).join('|');
      const early=summary();
      if(!early.includes('2회')||!early.includes('2개 부서')||!early.includes('테스트 어린이'))throw Error('Missing early summary '+early);
      if(state.services.length||state.serviceTypes.length||document.activeElement!==button)throw Error('Preview adopted rows or lost focus');
      renderHomeStart();
      if(summary()!==early)throw Error('Late totals erased preview');
      const card=id=>refs.songList.querySelector('[data-home-preview] [data-service-id="'+id+'"]');
      if(!card('test0')?.textContent.includes('테스트 어린이')||card('absent'))throw Error('Preview shortcut mismatch');
      card('test0').click();card('test1').click();
      if(opened.length||card('test1').getAttribute('aria-busy')!=='true')throw Error('Early adoption or lost click');
      const [t,r]=await api.readInitialLists();
      state.serviceTypes=t.map(normalizeWorshipServiceType);state.services=r.map(normalizeWorshipService);
      renderHomeStart();
      if(summary()!==early)throw Error('Preview differs from final summary');
      ticket.finish();ticket.finish();
      if(opened.join()!=='test1')throw Error('Latest pick must open exactly once');
      state.services=[];state.serviceTypes=[];renderHomeStart();
      ticket=api.prepareInitialReads();
      await new Promise(resolve=>setTimeout(resolve,0));
      card('test0').click();api.invalidate();await api.readInitialLists();
      state.services=r.map(normalizeWorshipService);ticket.finish();
      if(opened.length!==1)throw Error('Stale navigation after tab switch');
      state.services=[];state.serviceTypes=[];renderHomeStart();
      ticket=api.prepareInitialReads();ticket.discard();
      await new Promise(resolve=>setTimeout(resolve,0));
      if(summary().includes('2회'))throw Error('Discarded preview rendered');
    } finally {
      selectService=select;worshipAtomicClient=atomic;ticket?.discard();
      [fetchCachedSupabasePaged,fetchWorshipServiceListRows,state.serviceTypes,state.services]=original;
      renderHomeStart();
    }
   }""")
   # Deferred worship hydration cannot replace the whole-app overview.
   page.evaluate("""async()=>{
    const saved=[fetchCachedSupabasePaged,loadCalendarData,ensureUpcomingPublicWorshipServices];
    fetchCachedSupabasePaged=async()=>[];loadCalendarData=async()=>{};ensureUpcomingPublicWorshipServices=async()=>[];
    try {await hydrateSupplementalWorshipDataAfterInitialRender();}
    finally {[fetchCachedSupabasePaged,loadCalendarData,ensureUpcomingPublicWorshipServices]=saved;}
   }""")
   assert page.locator('.home-module').count()==5
   page.evaluate("""()=>{
    const d=toLocalDateStr(new Date());
    state.serviceTypes=[{id:'young-adult',name:'청년부 예배'},{id:'children',name:'어린이부 예배'}];
    state.services=[{id:'next',type_id:'young-adult',date:d},{id:'other',type_id:'children',date:d},
      {id:'none',type_id:'young-adult',date:d,_worshipSourceRef:{no_gathering:true}},
      {id:'expected',type_id:'young-adult',date:d,_expected:true}];
    state.songs=[{id:'one',title:'Test Song'},{id:'two',title:'Second Song'}];songCatalogLoaded=true;
    state.bibleTranslations=[{id:'GAE',name:'개역개정'},{id:'KRV',name:'개역한글'}];
    state.calendarData=[{date:d,liturgical:'교회력 fixture'}];state.calendarLoaded=true;
    render();
   }""")
   assert '2회' in page.locator('.home-module').nth(0).inner_text()
   assert '2개 부서' in page.locator('.home-module').nth(1).inner_text()
   assert '2곡' in page.locator('.home-module').nth(2).inner_text()
   assert '2개 역본' in page.locator('.home-module').nth(3).inner_text()
   assert '교회력 fixture' in page.locator('.home-start-header').inner_text()
   assert '교회력 fixture' not in page.locator('.home-module--operations').inner_text()
   assert page.locator('.home-calendar-context').inner_text().strip()=='교회력 fixture'
   page.locator('.home-calendar-context').focus()
   assert page.locator('.home-calendar-context').evaluate('(el)=>el===document.activeElement')
   page.screenshot(path=os.path.join(tempfile.gettempdir(),f'home-calendar-name-{engine}.png'))
   for rows in ([], [{'date':'2099-12-25','liturgical':'미래 절기'}],
                [{'date':'today','liturgical':'  ','note':'다른 일정'}]):
    page.evaluate("""rows=>{state.calendarData=rows.map(row=>({...row,date:row.date==='today'?toLocalDateStr(new Date()):row.date}));render()}""",rows)
    assert page.locator('.home-calendar-context').count()==0
    assert page.locator('.home-header-context time').count()==1
   page.evaluate("()=>{state.calendarData=[{date:toLocalDateStr(new Date()),liturgical:'교회력 fixture'}];render()}")

   # Saved receipts and browsing history are independent; latest save wins.
   page.evaluate("""()=>{
    rememberRecentEdit({module:'praise',selectedSongId:'one',selectedVersionId:'v1'},'Test Song','2026-10-20T01:00:00Z');
    rememberRecentEdit({module:'praise',selectedSongId:'one',selectedVersionId:'v2'},'Test Song','2026-10-21T01:00:00Z');
    rememberRecentEdit({module:'scripture',selectedScriptureId:'fixture'},'Fixture','2026-10-20T02:00:00Z');
    rememberRecentEdit({module:'praise',selectedSongId:'two'},'Invalid','invalid');
   }""")
   page.locator('[data-home-recent-view="edits"]').click()
   assert page.locator('.home-recent-list button').count()==2
   assert page.locator('.home-recent-list time').count()==2
   assert page.evaluate("homeRecentEditEntries()[0].snapshot.selectedVersionId")=='v2'
   page.evaluate("""()=>{
    const get=safeStorageGet,set=safeStorageSet;
    try {
     let payload;
     safeStorageSet=(scope,key,value)=>{payload=value;return true};persistPageTabsState();
     state.homeRecentView='work';state.recentEdits=[];
     safeStorageGet=()=>payload;readPageTabsState();
    } finally {safeStorageGet=get;safeStorageSet=set;}
   }""")
   assert page.evaluate('state.homeRecentView')=='edits'
   assert page.evaluate('state.recentEdits.length')==2
   page.locator('[data-home-recent-view="work"]').click()
   assert page.locator('.home-recent-list time').count()==0
   # Recent history is below all cards; switching it cannot move the overview.
   for width in (1280,800,390):
    page.set_viewport_size({'width':width,'height':800})
    page.locator('[data-home-recent-view="work"]').click()
    top=page.locator('.home-module').first.evaluate('el=>el.offsetTop')
    has_work=page.locator('.home-recent-list button').count()>0
    if not has_work:
     assert page.locator('.home-recent-list').bounding_box()['height']<50
    page.locator('[data-home-recent-view="edits"]').click()
    edits_top=page.locator('.home-module').first.evaluate('el=>el.offsetTop')
    assert abs(edits_top-top)<1
    assert page.locator('.home-recent').evaluate('el=>el.offsetTop >= document.querySelector(".home-overview").offsetTop + document.querySelector(".home-overview").offsetHeight')
    page.screenshot(path=os.path.join(tempfile.gettempdir(),f'home-compact-{engine}-{width}.png'),full_page=True)
    assert page.locator('.home-recent-note').count()==0
    assert page.locator('.home-recent-list button').first.bounding_box()['height']==80
   page.set_viewport_size({'width':1280,'height':800})
   page.locator('[data-home-recent-view="work"]').click()
   # This navigation fixture has complete local week data. The next case
   # explicitly clears one service to verify stalled-read protection.
   page.evaluate("state.loadedWorshipServiceIds=new Set(state.services.map(service=>service.id))")
   # The original sidebar routes remain functional, including stalled data.
   page.locator('#songList [data-service-week]').click()
   assert page.locator('.service-week-board').count()==2
   page.locator('#songList [data-service-list="public"]').click()
   assert page.evaluate('state.selectedServiceTypeId')=='__list'
   page.evaluate("()=>{window.homeOriginalLoadItems=loadServiceItems;state.loadedWorshipServiceIds.delete('next');loadServiceItems=()=>new Promise(()=>{});state.presenter.outputWindow=null}")
   page.locator('#songList [data-service-id="next"]').click()
   page.wait_for_function("state.module==='presenter'&&state.selectedServiceId==='next'",timeout=3000)
   page.wait_for_selector('[data-service-view-loading="next"]',state="attached",timeout=3000)
   assert page.locator('[data-service-view-loading="next"]').count()==1
   assert page.evaluate('!isPresenterOutputWindowOpen()')
   page.evaluate("()=>{loadServiceItems=window.homeOriginalLoadItems;state.module='home';state.selectedServiceId=null;state.selectedServiceTypeId=null;clearDirtyState();render()}")
   # Continuation is a bounded navigation record, not a draft/body copy.
   page.evaluate("""()=>{
    state.recentWork=[];
    rememberRecentWork({module:'home'});
    rememberRecentWork({module:'praise'});
    rememberRecentWork({module:'praise',selectedSongId:'one',selectedVersionId:'v1',draft:'DO NOT STORE',search:'private query'});
    rememberRecentWork({module:'praise',selectedSongId:'one',selectedVersionId:'v1'});
    rememberRecentWork({module:'bulletin',selectedServiceId:'next',presenterBulletinServiceId:'next'});
    rememberRecentWork({module:'scripture',selectedBookCode:'GEN',selectedBibleTranslationId:'GAE',selectedBibleChapter:3,selectedBibleVerse:16});
    rememberRecentWork({module:'presenter',selectedServiceId:'next',selectedServiceTypeId:'young-adult'});
    render();
   }""")
   assert page.locator('[data-home-recent]').count()==4
   assert page.locator('.home-recent-list button').first.evaluate("e=>{const a=e.getBoundingClientRect(),b=e.querySelector('span').getBoundingClientRect();return Math.abs((a.top+a.bottom)-(b.top+b.bottom))<1&&a.height===80&&b.height===38}")
   assert page.evaluate("!JSON.stringify(state.recentWork).includes('DO NOT STORE')&&!JSON.stringify(state.recentWork).includes('private query')")
   assert '3:16' in page.locator('.home-recent').inner_text()
   page.evaluate("""()=>{
    const get=safeStorageGet,set=safeStorageSet;
    try {
     safeStorageSet=(scope,key,value)=>{if(key===MINDEX_TAB_STATE_STORAGE_KEY)window.recentTabsPayload=value;return true};
     persistPageTabsState();state.recentWork=[];
     safeStorageGet=(scope,key)=>key===MINDEX_TAB_STATE_STORAGE_KEY?window.recentTabsPayload:null;
     readPageTabsState();
    } finally {safeStorageGet=get;safeStorageSet=set;}
    render();
   }""")
   assert page.locator('[data-home-recent]').count()==4
   page.evaluate("()=>{window.homeConfirm=confirmSaveBeforeLeaving;confirmSaveBeforeLeaving=async()=>false}")
   page.locator('[data-home-recent="praise:one"]').click()
   assert page.evaluate("state.module==='home'")
   page.evaluate("()=>{confirmSaveBeforeLeaving=window.homeConfirm;window.homeForms=loadForms;loadForms=async()=>{}}")
   page.locator('[data-home-recent="praise:one"]').click()
   page.wait_for_function("state.module==='praise'&&state.selectedSongId==='one'&&state.selectedVersionId==='v1'")
   assert page.evaluate('!isPresenterOutputWindowOpen()')
   page.evaluate("()=>{loadForms=window.homeForms;state.module='home';state.selectedSongId=null;state.selectedVersionId=null;render()}")
   for theme in ('light','dark'):
    page.evaluate('(t)=>applyTheme(t)',theme)
    for width in (1280,800,390):
     page.set_viewport_size({'width':width,'height':800})
     assert page.locator('.home-start').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
     page.locator('.home-module h2 button').first.focus()
     page.locator('#detailPane').screenshot(path=f'/tmp/mindex-overview-{engine}-{theme}-{width}.png')
   page.set_viewport_size({'width':1280,'height':800})
   for module in ('service','bulletin','praise','scripture','operations'):
    page.evaluate("()=>{state.module='home';state.selectedServiceId=null;state.selectedServiceTypeId=null;state.search='';clearDirtyState();render()}")
    page.locator(f'.home-module h2 [data-home-module="{module}"]').click()
    page.wait_for_function('(m)=>state.module===m',arg=module)
   page.evaluate("()=>{state.module='home';state.serviceTypes=[];state.serviceError='Failed to fetch';songCatalogLoaded=false;state.bibleTranslations=[];state.selectedServiceTypeId=null;render()}")
   assert page.locator('.home-module').count()==5
   assert page.locator('.empty-verse,.home-next').count()==0
   assert '불러오지 못했습니다' in page.locator('.home-module').nth(0).inner_text()
   assert '0곡' not in page.locator('.home-module').nth(2).inner_text()
   assert '0개 역본' not in page.locator('.home-module').nth(3).inner_text()
   # Home totals are independent of reader selection and full catalogue loads.
   result=page.evaluate("""async()=>{
    const check=(ok,message)=>{if(!ok)throw Error(message)};
    const originalClient=state.client, originalCanRead=canUseClientData;
    const before=JSON.stringify([state.songs,state.bibleTranslations,state.selectedBibleTranslationId,state.selectedBookCode,songCatalogLoaded]);
    const calls=[];let resolveSongs,resolveEditions;
    const editionsFixture=[{name:'King James Version (CrossWire 1769)',language:'en'},{name:'표준새번역',language:'ko'},{name:'개역개정',language:'ko'},{name:'ASV',language:'en'}];
    const editionsBefore=JSON.stringify(editionsFixture);
    check(homeBibleEditionNames(editionsFixture).join(' · ')==='개역개정 · 표준새번역 · ASV · KJV','home edition labels/order');
    check(JSON.stringify(editionsFixture)===editionsBefore,'home reordered source rows');
    const responses={mindex_songs:new Promise(r=>resolveSongs=r),mindex_bible_translations:new Promise(r=>resolveEditions=r)};
    const client={from:table=>({select:(fields,options)=>{
     calls.push({table,fields,options});
     return {eq(){return this},abortSignal(){return responses[table]}};
    }})};
    try {
     state.client=client;canUseClientData=()=>true;homeOverviewStats=null;
     state.module='home';renderHomeStart();
     const pending=loadHomeOverviewStats();
     await new Promise(resolve=>setTimeout(resolve,0));
     check(calls.length===2,'duplicate summary requests');
     state.module='praise';render();
     resolveSongs({count:1133,error:null});
     resolveEditions({data:[{id:'one',name:'개역개정',canonical_source:{}},{id:'two',name:'ASV',canonical_source:'source'},{id:'legacy',name:'legacy',canonical_source:null}],error:null});
     await pending;
     check(state.module==='praise'&&!document.querySelector('.home-start'),'late totals replaced navigation');
     check(homeOverviewStats.songs===1133&&homeOverviewStats.editions===2,'source-qualified totals');
     check(JSON.stringify([state.songs,state.bibleTranslations,state.selectedBibleTranslationId,state.selectedBookCode,songCatalogLoaded])===before,'summary changed reader/catalogue state');
     const songQuery=calls.find(call=>call.table==='mindex_songs');
     const editionQuery=calls.find(call=>call.table==='mindex_bible_translations');
     check(songQuery.fields==='id'&&songQuery.options.head&&songQuery.options.count==='exact','song count downloaded catalogue');
     check(!editionQuery.fields.includes('*')&&!editionQuery.fields.includes('text'),'edition query fetched bodies');
     state.module='home';renderHomeStart();
     check(calls.length===2,'summary ignored freshness window');
     responses.mindex_songs=Promise.resolve({error:{message:'offline'}});
     responses.mindex_bible_translations=Promise.resolve({error:{message:'offline'}});
     await loadHomeOverviewStats({force:true});
     check(document.querySelectorAll('[data-home-overview-retry]').length===2,'summary error has no retry');
     responses.mindex_songs=Promise.resolve({count:0,error:null});
     responses.mindex_bible_translations=Promise.resolve({data:[],error:null});
     const renders=[];
     const homeObserver=new MutationObserver(records=>renders.push(...records.flatMap(r=>[...r.addedNodes].filter(n=>n.matches?.('.home-start')))));
     homeObserver.observe(refs.detailPane,{childList:true});
     await loadHomeOverviewStats({force:true});
     homeObserver.disconnect();
     check(renders.length===2,'summary should only render each independent result once');
     check(homeOverviewStats.songs===0&&homeOverviewStats.editions===0,'zero treated as unknown');
     return 'PASS lightweight independent catalogue totals, coalescing, read errors and zero';
    } finally {state.client=originalClient;canUseClientData=originalCanRead;homeOverviewStats=null;}
   }""")
   print(engine,result,flush=True)
   page.evaluate("""async()=>{
    const old={catalog:state.singleSongCatalog,client:state.client,read:canUseClientData,activation:ensureSingleSongActivation};
    const rows=['SONG-CONT-9000-0001','SONG-CONT-9000-0002','SONG-CONT-9001-0001'].map((id,i)=>({id,metadata:{title:'검증 곡 '+i},content:{forms:[]},relations:{same_song:i<2?['SONG-CONT-9000-0001','SONG-CONT-9000-0002'].filter(x=>x!==id):[]}}));
    let calls=0;try{state.singleSongCatalog=MindexSingleSong.createCatalog(rows);state.client={from:()=>{calls++;return {select(){return this},eq(){return this},abortSignal:async()=>({data:[],error:null})}}};canUseClientData=()=>true;ensureSingleSongActivation=async()=>{};homeOverviewStats=null;
     const before=JSON.stringify(state.songs);await loadHomeOverviewStats({force:true});
     if(homeOverviewStats.songs!==2||calls!==1||before!==JSON.stringify(state.songs))throw Error('Home must count complete logical groups without loading lyric records');
    }finally{state.singleSongCatalog=old.catalog;state.client=old.client;canUseClientData=old.read;ensureSingleSongActivation=old.activation;homeOverviewStats=null;}
   }""")
   result=page.evaluate("""async()=>{
    const original=state.client,canRead=canUseClientData;
    const calls=[];
    let resolve;
    const pending=new Promise(r=>resolve=r);
    try {
     canUseClientData=()=>false;
     state.client={from(table){const call={table};calls.push(call);return {
      select(fields){call.fields=fields;return this},order(){return this},limit(n){call.limit=n;return this},abortSignal(){return pending}
     }}};
     state.homeRecentView='edits';state.module='home';
     const first=loadHomeRecentEdits();void loadHomeRecentEdits();
     state.module='praise';refs.detailPane.innerHTML='<div id="recent-navigation-sentinel"></div>';
     resolve({data:[{id:'next',service_id:'next',updated_at:'2026-10-21T02:00:00Z'}],error:null});await first;
     if(!document.querySelector('#recent-navigation-sentinel'))throw Error('late recent response replaced destination');
     if(calls.length!==2||calls.some(c=>c.limit!==12||/content|layout|text|\*/.test(c.fields)))throw Error('recent query unbounded or fetched bodies');
     if(!homeRecentEditEntries().some(e=>e.key==='presenter:next'))throw Error('server saves missing');
     state.client={from(){return {select(){return this},order(){return this},limit(){return this},abortSignal(){return Promise.resolve({error:{message:'offline'}})}}}};
     state.module='home';await loadHomeRecentEdits();
     if(!homeRecentEditsCache.error||!document.querySelector('[data-home-recent-retry]'))throw Error('read failure hidden');
     return 'PASS bounded recent save queries, coalescing, navigation guard and read failure';
    } finally {state.client=original;canUseClientData=canRead;homeRecentEditsCache=null;state.homeRecentView='work';}
   }""")
   print(engine,result,flush=True)
   print('PASS home overview, five routes, unknown/error states, sidebar navigation',engine,flush=True)
   browser.close()
finally:server.shutdown()
