import os
from pathlib import Path
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import launch_chromium,start_local_app_server,sync_playwright
from smoke_app import prepare_server_state_fixture
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1280,'height':900})
   page.add_init_script('Element.prototype.requestFullscreen=async()=>{};window.open=()=>null')
   page.route('**/*supabase*/**',lambda r:r.abort())
   page.route('**/app.runtime.js*',lambda r:r.fulfill(path=str(Path(__file__).resolve().parents[1]/'app.js'),content_type='text/javascript'))
   page.goto(url+'?mindexSmokeRaw=1',wait_until='load')
   # The entry and installed scripture scripts load independently.
   page.wait_for_function("!!window.MINDEX_SERVICE_ENTRY && typeof window.MindexInstalledScripture?.restoreReader === 'function'")
   prepare_server_state_fixture(page)
   print(engine,page.evaluate('''async()=>{
    const check=(v,m)=>{if(!v)throw Error(m)};
    const realDirty=hasDirtyChanges, realCapture=captureCleanFingerprint;
    const sid='dddddddd-dddd-4ddd-8ddd-dddddddddddd',sec='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    let dirty=false,live=false,gate=null,entered=null,fail=false,renders=0,reads=0;
    state.client={};state.module='service';state.selectedServiceId=sid;state.loading=false;state.saving=false;state.presenter.outputPendingAt=0;
    state.presenterPreparationDrafts={};state.presenterPreparationApplyingServiceIds.clear();
    pendingSundayEditSync.clear();state.dirtyServiceElementIds.clear();state.dirtyServiceStructureIds.clear();state.dirtyServiceTypeIds.clear();
    hasDirtyChanges=()=>dirty;isPresenterOutputWindowOpen=()=>live;render=()=>{renders++};showToast=()=>{};captureCleanFingerprint=()=>{};
    state.services=[{id:sid,title:'old',type_id:'test'},{id:'other',title:'retain'}];state.serviceItems={[sid]:[]};state.serviceTypes=[];state.worshipSections=[];state.worshipElements=[];
    const rows={mindex_worship_services:[{id:sid,title:'fresh',service_date:'2026-10-18',service_type_id:'test'}],mindex_worship_sections:[{id:sec,service_id:sid,title:'찬양',section_key:'praise',sort_order:1}],mindex_worship_elements:[{id:'ffffffff-ffff-4fff-8fff-ffffffffffff',section_id:sec,element_type:'praise',sort_order:1,config:{manualLyrics:'사용자 가사',formHint:'V2-C-V1-C'},source_ref:{label:'찬양'}}],mindex_worship_presenter_slides:[]};
    fetchSupabasePaged=async(table,sel,build)=>{reads++;let result=structuredClone(rows[table]||[]);const q={in:(key,ids)=>{result=result.filter(r=>ids.includes(r[key]));return q},order:()=>q};build(q);if(sel!=='*')result=result.map(row=>Object.fromEntries(sel.split(',').filter(key=>Object.hasOwn(row,key)).map(key=>[key,row[key]])));if(entered){entered();entered=null}if(gate)await gate;if(fail)throw Error('fixture');return result};
    const run=()=>MINDEX_SERVICE_ENTRY.check(sid);
    const hold=()=>{let release;gate=new Promise(r=>release=r);return {started:new Promise(r=>entered=r),release:()=>{gate=null;release()}}};
    const presenter=JSON.stringify(state.presenter),songs=JSON.stringify(state.songs),music=state.serviceMusic;
    dirty=true;check(await run()===false&&reads===0,'dirty read');dirty=false;
    live=true;check(await run()===false&&reads===0,'live read');live=false;
    let h=hold(),pending=run();await h.started;check(await run()===false,'duplicate');document.dispatchEvent(new Event('input'));h.release();check(await pending===false&&renders===0,'edit race');
    h=hold();pending=run();await h.started;state.selectedServiceId='other';h.release();check(await pending===false,'navigation race');state.selectedServiceId=sid;
    h=hold();pending=run();await h.started;live=true;h.release();check(await pending===false,'output race');live=false;
    fail=true;check(await run()===false&&state.services[0].title==='old','partial failure');fail=false;
    check(await run()===true,'refresh failed');check(state.services[0].title==='fresh'&&state.services[1].title==='retain','scope');
    check(state.worshipElements[0].config.formHint==='V2-C-V1-C','manual form');
    check(JSON.stringify(state.presenter)===presenter&&JSON.stringify(state.songs)===songs&&state.serviceMusic===music,'transport or song modified');
    check(!document.getElementById('refreshDbBtn'),'button remains');
    // Entry refresh must read the native reference, not replace an already loaded
    // atomic model with a legacy-only row after the initial render.
    const nativeId='SONG-HYMN-N301-0001';
    const nativeRecord={id:nativeId,revision:1,metadata:{title:'지금까지 지내온 것',hymn_no:'301'},content:{name:'새찬송가',forms:[]}};
    installSingleSongSession([nativeRecord],{read:async()=>[nativeRecord],save:async()=>{throw Error('forbidden')}});
    rows.mindex_worship_elements[0].praise_record_id=nativeId;
    rows.mindex_worship_elements[0].song_id=null;
    rows.mindex_worship_elements[0].song_version_id=null;
    state.serviceItems[sid]=groupWorshipElements(rows.mindex_worship_sections,rows.mindex_worship_elements)[sid];
    check(state.serviceItems[sid][0].song_id===nativeId,'initial native reference');
    check(await run()===true,'native entry refresh');
    check(state.worshipElements[0].praise_record_id===nativeId&&state.serviceItems[sid][0].song_id===nativeId,'entry refresh erased native reference');
    check(state.worshipElements[0].config.formHint==='V2-C-V1-C','native form preserved');
    // Background tab refresh adopts the same atomic revision as the visible model.
    let duringAtomic=null,conditionalReads=0,bodyReads=0;
    const aggregate={revision:'2',service:{...rows.mindex_worship_services[0],title:'atomic fresh'},sections:rows.mindex_worship_sections,elements:rows.mindex_worship_elements,slides:[]};
    state.client={rpc:async(name,{sid:requested,known_revision})=>{
      check(name==='get_worship_service_if_changed_v1'&&requested===sid,'unexpected tab query');
      conditionalReads++;
      if(duringAtomic)duringAtomic();
      if(aggregate.revision===known_revision)return {data:{status:'unchanged'}};
      bodyReads++;return {data:{status:'changed',aggregate:structuredClone(aggregate)}};
    }};
    check(await MINDEX_SERVICE_ENTRY.check(sid,undefined,{background:true}),'background refresh');
    const atomic=await worshipAtomicClient();
    check(atomic.baseline(sid).revision==='2'&&state.services[0].title==='atomic fresh','model/revision mismatch');
    duringAtomic=()=>document.dispatchEvent(new Event('input'));aggregate.revision='3';aggregate.service.title='must defer';
    check(await MINDEX_SERVICE_ENTRY.check(sid,undefined,{background:true})===false,'late input accepted');
    check(atomic.baseline(sid).revision==='2'&&state.services[0].title==='atomic fresh','late input changed baseline');
    duringAtomic=()=>{state.serviceMusic.playing=true};
    check(await MINDEX_SERVICE_ENTRY.check(sid,undefined,{background:true})===false,'late playback accepted');
    check(atomic.baseline(sid).revision==='2'&&state.services[0].title==='atomic fresh','late playback changed baseline');
    state.serviceMusic.playing=false;duringAtomic=null;

    aggregate.revision='2';
    const refresh=document.querySelector('#refreshDataBtn'),beforeClick=conditionalReads;
    dirty=true;refresh.click();dirty=false;live=true;refresh.click();live=false;
    check(!refresh.disabled&&conditionalReads===beforeClick,'manual refresh bypassed draft/output guard');
    refresh.click();refresh.click();
    check(refresh.disabled&&refresh.getAttribute('aria-busy')==='true','manual refresh not busy');
    for(let i=0;i<100&&refresh.disabled;i++)await new Promise(resolve=>setTimeout(resolve,10));
    check(!refresh.disabled&&!refresh.hasAttribute('aria-busy')&&conditionalReads===beforeClick+1,'manual refresh did not finish exactly once');
    const noChangeRenders=renders,requestsBefore=conditionalReads,bodiesBefore=bodyReads;
    check(await MINDEX_SERVICE_ENTRY.enter(sid,{background:true}),'same-revision tab entry failed');
    check(conditionalReads===requestsBefore+1&&bodyReads===bodiesBefore,'unchanged tab read a body');
    check(renders===noChangeRenders,'same revision repainted the board');
    state.loadedWorshipServiceIds.delete(sid);
    check(await MINDEX_SERVICE_ENTRY.enter(sid,{background:true})&&bodyReads===bodiesBefore+1,'invalidated tab did not restore body');
    const originalEntry=MINDEX_SERVICE_ENTRY.enter,originalLoad=loadServiceItems,originalTypes=state.serviceTypes;
    let finishTabCheck,backgroundCheck;
    MINDEX_SERVICE_ENTRY.enter=(id,options)=>{
      backgroundCheck=id===sid&&options.background===true;
      return new Promise(resolve=>finishTabCheck=resolve);
    };
    loadServiceItems=async()=>{};state.serviceTypes=[{id:'test'}];
    await applyBrowserHistorySnapshot({module:'service',selectedServiceId:sid},{pageTab:true});
    check(backgroundCheck&&typeof finishTabCheck==='function'&&!state.applyingBrowserHistory,'tab waited for optional refresh');
    finishTabCheck(false);MINDEX_SERVICE_ENTRY.enter=originalEntry;loadServiceItems=originalLoad;state.serviceTypes=originalTypes;

    const restoreReader=MindexInstalledScripture.restoreReader, previousRender=render;
    const beforeRouteTest={module:state.module,selectedServiceId:state.selectedServiceId};
    let releaseOld, releaseNew, routeReads=0;
    MindexInstalledScripture.restoreReader=()=>new Promise(resolve=>{
      if(state.module==='scripture')releaseOld=resolve;
      else releaseNew=resolve;
    });
    render=()=>{routeReads++;};
    const oldRoute=applyBrowserHistorySnapshot({module:'scripture'},{pageTab:true});
    const newRoute=applyBrowserHistorySnapshot({module:'manuals'},{pageTab:true});
    releaseOld();await oldRoute;
    check(state.applyingBrowserHistory&&routeReads===0,'obsolete tab rendered or unlocked the new route');
    releaseNew();await newRoute;
    check(!state.applyingBrowserHistory&&routeReads===1,'latest route did not finish');
    MindexInstalledScripture.restoreReader=restoreReader;render=previousRender;
    Object.assign(state,beforeRouteTest);

    // Exercise actual tab activation with an isolated route renderer, no save or network writes.
    confirmSaveBeforeLeaving=async()=>true;syncActivePageTabState=()=>{};
    state.pageTabs=[{id:'tab-a',snapshot:{selectedServiceId:sid}},{id:'tab-b',snapshot:{selectedServiceId:'other'}}];state.pageTabIndex=0;
    applyPageTabSnapshot=async i=>{state.selectedServiceId=state.pageTabs[i].snapshot.selectedServiceId;};
    const tabs=document.createElement('div');tabs.innerHTML='<button>A</button><button>B</button>';document.body.append(tabs);
    let tabTurn;tabs.children[0].onclick=()=>{tabTurn=activatePageTab(0)};tabs.children[1].onclick=()=>{tabTurn=activatePageTab(1)};
    h=hold();pending=MINDEX_SERVICE_ENTRY.enter(sid);await h.started;
    tabs.children[1].click();await tabTurn;tabs.children[0].click();await tabTurn;
    const renderCount=renders;h.release();check(await pending===false&&renders===renderCount,'obsolete A response applied after tab return');
    // Same-service click must preserve draft baseline, explicit selections and live DOM/caret.
    hasDirtyChanges=realDirty;captureCleanFingerprint=realCapture;
    serviceNavigationBlocked=()=>false;rememberSetlistArchiveHistory=()=>{};markWorshipServiceExplicitlyRequested=()=>{};renderCurrentServiceModuleDetail=()=>{throw Error('reselection rerendered')};renderServiceList=()=>{};syncBrowserHistory=()=>{};
    Object.keys(state.dirty).forEach(k=>state.dirty[k]=false);state.module='service';state.selectedServiceId=sid;state.loadedWorshipServiceIds.add(sid);
    state.serviceItems[sid]=[{id:'manual',song_id:'chosen-song',song_version_id:'chosen-version',memo:serializeServiceItemMemo({formHint:'V2-C-V1-C',inputMode:'lyrics_db'})}];
    captureCleanFingerprint('service');const baseline=state.cleanFingerprints.service;state.services[0].title='unsaved edit';state.dirty.service=true;
    const editor=document.createElement('textarea');editor.dataset.serviceItemField='raw_title';editor.dataset.initialValue='saved';editor.value='typed but not committed';document.body.append(editor);editor.focus();editor.setSelectionRange(3,7);
    const items=JSON.stringify(state.serviceItems[sid]),button=document.createElement('button');button.onclick=()=>selectService(sid);document.body.append(button);button.click();
    check(hasDirtyChanges({reconcile:true})&&state.cleanFingerprints.service===baseline,'draft re-baselined');
    check(editor.isConnected&&editor.value==='typed but not committed'&&editor.selectionStart===3,'DOM draft lost');
    check(JSON.stringify(state.serviceItems[sid])===items,'manual song/version/form lost');
    state.module='presenter';state.presenter.viewServiceId=sid;await openServiceInPresenter(sid);
    check(state.cleanFingerprints.service===baseline&&JSON.stringify(state.serviceItems[sid])===items&&editor.isConnected,'presenter reselection lost draft');
    return 'PASS entry races, real reselection/tab handlers, draft DOM/baseline and chosen song/version/form preservation';
   }'''),flush=True)
   page.evaluate('''()=>{state.module='presenter';document.body.classList.remove('ui-booting');document.documentElement.classList.remove('ui-booting');document.querySelectorAll('.boot-screen,#bootScreen,#bootStatus').forEach(e=>e.remove());document.body.dataset.module='presenter';renderGlobalPlaybackControls();const host=document.createElement('main');host.style.cssText='position:fixed;top:100px;left:300px;width:300px';host.innerHTML=renderWorshipSetlistLeaderEditor({id:'fixture',leader:'김광한 전도사'});document.body.append(host);window.testLeader=host.querySelector('input');}''')
   for width in (1280,800):
    page.set_viewport_size({'width':width,'height':900})
    layout=page.evaluate('''()=>{const c=getComputedStyle(testLeader),bar=document.querySelector('.topbar-actions'),rect=bar.getBoundingClientRect(),items=[...bar.children].filter(e=>e.getBoundingClientRect().width&&getComputedStyle(e).display!=='none');return {leader:[c.paddingLeft,c.paddingRight,testLeader.scrollWidth,testLeader.clientWidth],bar:[rect.left,rect.right,rect.width,rect.height],overflow:items.some(e=>e.getBoundingClientRect().right>rect.right+1),grid:getComputedStyle(document.querySelector('.topbar')).gridTemplateColumns,topbarRight:getComputedStyle(document.body).getPropertyValue('--topbar-right-w')};}''')
    assert layout['leader'][0:2]==['10px','10px'] and layout['leader'][2]<=layout['leader'][3]+1,(engine,width,layout)
    assert layout['bar'][2]>=100 and layout['bar'][3]>=20,(engine,width,layout)
    assert not layout['overflow'],(engine,width,layout)
   page.screenshot(path='/tmp/service-entry-'+engine+'.png');browser.close()
finally:server.shutdown()
