"""Common deck cards with a deliberate opaque Keynote protocol double, offline."""
import os
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'
from urllib.parse import urlsplit
from smoke_app import start_local_app_server, sync_playwright, launch_chromium

PLAYER = r'''window.__mindexKeynoteController={
 state:'IdleAtInitialState',currentSceneIndex:0,nextSceneIndex:1,currentSlideIndex:0,advances:0,jumps:0,
 script:{numScenes:25,slideList:Array.from({length:24},(_,n)=>'slide'+n),events:Array.from({length:25},(_,n)=>({effects:n===24?[{type:'transition'}]:[]}))},
 scriptManager:{slideIndexFromSceneIndex:n=>n<2?0:n-1},
 draw(){document.getElementById('stage').textContent='Page '+(this.currentSlideIndex+1)},
 jumpToScene(n){this.jumps++;this.currentSceneIndex=n;this.currentSlideIndex=n<2?0:n-1;this.nextSceneIndex=n===24?-1:n+1;this.state='IdleAtInitialState';this.draw()},
 changeState(s){this.state=s},
 advanceToNextBuild(){if(this.state==='IdleAtFinalState')this.currentSceneIndex=this.nextSceneIndex;this.advances++;this.nextSceneIndex=this.currentSceneIndex===24?-1:this.currentSceneIndex+1;const n=this.nextSceneIndex<0?this.currentSceneIndex:this.nextSceneIndex;this.currentSlideIndex=n<2?0:n-1;this.state='IdleAtFinalState';this.draw();return true},
 goBackToPreviousBuild(){if(this.state==='IdleAtInitialState')this.currentSceneIndex=Math.max(0,this.currentSceneIndex-1);this.currentSlideIndex=this.currentSceneIndex<2?0:this.currentSceneIndex-1;this.nextSceneIndex=this.currentSceneIndex+1;this.state='IdleAtInitialState';this.draw()}
};__mindexKeynoteController.draw();'''
server, url = start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1440,'height':1000});errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc or r.request.url.startswith(('blob:','data:')) else r.abort())
   page.goto(url+'?mindexSmokeRaw=1')
   page.wait_for_function('typeof presenterKeynoteHtmlDeckAsset==="function" && !document.body.classList.contains("ui-booting")')
   page.evaluate(r'''async(player)=>{
    window.check=(v,m)=>{if(!v)throw Error(m)};
    const module=await keynoteHtmlRuntime(), hash='a'.repeat(64), service={id:'cards-service',type_id:'custom',date:'2026-10-25',title:'Offline Keynote cards'};
    window.cardManifest={format:'apple-keynote-html-v1',runtimeSha256:module.KEYNOTE_HTML_RUNTIME_SHA256,sourceSha256:hash,pages:24,scenes:25,slides:Array.from({length:24},(_,page)=>({thumbnail:'assets/page'+page+'.jpeg',sceneStart:page===0?0:page+1,scenes:page===0?2:1})),files:{'assets/player/main.js':{size:1,sha256:module.KEYNOTE_HTML_RUNTIME_SHA256},'assets/header.json':{size:1,sha256:hash}}};
    cardManifest.slides.forEach(s=>cardManifest.files[s.thumbnail]={size:1,sha256:hash});
    const bytes=new TextEncoder().encode(JSON.stringify(cardManifest)), digest=await presenterPptxDigest(bytes);
    const original={format:'key',name:'original.key',url:new URL('/original.key',location.href).href,size:100,sha256:hash};
    window.cardAsset={kind:'file',name:'original.key',url:original.url,original,keynoteHtml:{format:'apple-keynote-html-v1',url:new URL('/cards/manifest.json',location.href).href,sha256:digest,sourceSha256:hash,pages:24,poster:new URL('/cards/assets/page0.jpeg',location.href).href}};
    state.client=null;state.services=[service];state.selectedServiceId=service.id;state.module='presenter';state.loading=false;state.saving=false;
    state.serviceItems={[service.id]:[{id:'card-item',service_id:service.id,label:'참고 화면',raw_title:'original.key',sort_order:1,memo:serializeServiceItemMemo({elementType:'file',inputMode:'asset',asset:cardAsset,note:'preserve',audioTiming:{starts:[1,2]}})}]};
    state.serviceItems[service.id].push({id:'other-deck',service_id:service.id,label:'참고 화면',raw_title:'Other deck',sort_order:2,memo:serializeServiceItemMemo({elementType:'file',inputMode:'asset',asset:{kind:'imported_deck',name:'Other deck',slides:[{url:new URL('/other1.jpeg',location.href).href},{url:new URL('/other2.jpeg',location.href).href}]}})});
    window.originalMemo=getServiceItems(service.id)[0].memo;window.manifestReads=0;
    fetchPresenterPptxBytes=async()=>{manifestReads++;await new Promise(r=>setTimeout(r,60));if(manifestReads===1)throw Error('temporary metadata failure');return bytes};
    loadPresenterKeynoteHtml=async()=>({module,manifest:cardManifest,player});
    renderPresenterControlState=()=>{refs.detailPane.innerHTML=renderPresenterSlideBoard(state.presenter.slides,state.presenter.index,service.id)};
    publishPresenterState=()=>{};preparePresenterService(service.id);renderPresenterControlState();
    window.cardIndexes=()=>state.presenter.slides.flatMap((s,i)=>s.keynote?[i]:[]);
   }''',PLAYER)
   page.wait_for_function('[...presenterKeynoteHtmlManifests.values()].some(entry=>entry.error)')
   assert page.evaluate('cardIndexes().length')==0
   page.locator('.svc-slide-thumb[data-presenter-slide-id="other-deck:imported-deck:1"]').click()
   assert page.locator('[data-keynote-html-files]').is_visible() is False  # folder control is inside the collapsed disclosure
   folder = page.get_by_text('폴더로 연결',exact=True)
   assert not folder.is_visible()
   page.get_by_text('자료 관리',exact=True).click()
   assert folder.is_visible()
   page.locator('[data-keynote-html-files]').evaluate("""input=>{
    window.folderRequests=0;
    input.addEventListener('click',event=>{window.folderRequests++;event.preventDefault()},{once:true});
   }""")
   folder_button=page.get_by_role('button',name='폴더로 연결')
   folder_button.focus()
   assert folder_button.evaluate("button=>button===document.activeElement")
   folder_button.press('Enter')
   assert page.evaluate('folderRequests')==1
   page.get_by_text('자료 관리',exact=True).click()
   assert not folder.is_visible()
   page.get_by_role('button',name='다시 시도',exact=True).click()
   page.wait_for_function('cardIndexes().length===24')
   cards=page.locator('.svc-slide-thumb[data-presenter-slide-id^="card-item:imported-deck:"]:not([data-presenter-slide-id$=":after-blank"])')
   assert cards.count()==24
   assert page.get_by_text('24장',exact=True).is_visible()
   group=page.locator('.svc-board-subgroup[data-service-element-id="card-item"]')
   title=group.locator('header input[data-service-item-field="asset_name"]')
   assert group.locator('input[data-service-item-field="asset_name"]').count()==1
   assert title.input_value()=='original.key'
   assert 'original.key' not in group.locator('header .svc-board-subgroup-head').inner_text()
   title.click()
   assert title.evaluate('(input)=>input===document.activeElement')
   assert title.evaluate("""input=>serviceInputFeedbackFields(input.closest('.svc-board-subgroup')
     .querySelector('.svc-board-subgroup-control-item')).includes(input)""")
   menu=group.locator('details.svc-deck-more')
   replace=menu.locator('input[data-keynote-public-upload]')
   download=menu.get_by_role('button',name='원본 다운로드')
   assert not replace.is_visible() and not download.is_visible()
   menu.get_by_text('자료 관리',exact=True).click()
   assert download.is_visible() and menu.get_by_text('원본 공개 저장',exact=True).is_visible()
   with page.expect_file_chooser():
    menu.locator('[data-deck-file-label]').click()
   menu.get_by_text('자료 관리',exact=True).click()
   original_viewport=page.viewport_size
   for width in (1440, 820):
    page.set_viewport_size({**original_viewport, 'width':width})
    assert cards.first.evaluate("""card=>{
      const grid=card.closest('.svc-board-grid'), layout=grid.parentElement;
      const status=layout.querySelector('[data-keynote-page]');
      const groupBounds=layout.getBoundingClientRect(), gridBounds=grid.getBoundingClientRect();
      return gridBounds.width>0 && groupBounds.width-gridBounds.width<1
        && Math.abs(groupBounds.left-gridBounds.left)<1
        && status.getBoundingClientRect().bottom<=gridBounds.top;
    }"""), f'{engine} {width}px: Keynote controls must sit above the full-width thumbnails'
   page.set_viewport_size(original_viewport)
   assert page.locator('[data-keynote-html-files], [data-keynote-auto-connect], [data-keynote-html-action="status"]').count()==0
   page.evaluate('''()=>{
    check(manifestReads===2,'manifest was read repeatedly after explicit retry');check(getServiceItems('cards-service')[0].memo===originalMemo,'read projection mutated memo');
    check(state.presenter.slides[state.presenterBoardSelection.indexes[0]]?.id==='other-deck:imported-deck:1','late metadata moved the other deck selection');
    check(state.presenter.slides.filter(s=>s.keynote).every((s,n)=>s.keynote.page===n&&s.imageSrc.endsWith('page'+n+'.jpeg')),'card thumbnails/pages collapsed');
   }''')
   cards.nth(11).click()
   assert page.evaluate('state.presenterBoardSelection.indexes[0]===cardIndexes()[11]')
   # Prepared cards must update the common preview/count without opening output
   # or changing the live cursor. Editor inputs outside the transport stay intact.
   page.evaluate('''()=>{
    const sidebar=document.createElement('aside');sidebar.id='prepared-preview-fixture';
    sidebar.innerHTML=renderPresenterRightSidebar(state.services[0],state.presenter.slides,true,state.presenter.index);
    const toolbar=document.createElement('div');toolbar.className='svc-presenter-toolbar';
    toolbar.innerHTML=renderPresenterToolbarScripture(state.services[0],[{liveScriptureControl:true,elementId:'citation'}]);
    toolbar.querySelector('input[type=text]').value='unsaved draft';document.body.append(toolbar);
    document.body.append(sidebar);refs.detailPane.id='servicePresenterControls';window.beforePreviewCursor=state.presenter.index;
   }''')
   cards.nth(2).click()
   assert page.locator('#prepared-preview-fixture [data-presenter-jump-input]').input_value()==str(page.evaluate('cardIndexes()[2]+1'))
   assert page.locator('#prepared-preview-fixture .svc-presenter-live-preview img').get_attribute('src').endswith('page2.jpeg')
   assert page.locator('.svc-presenter-toolbar [data-presenter-citation-reference-input]').input_value()=='unsaved draft'
   assert page.evaluate('!isPresenterOutputWindowOpen()'), page.evaluate('({index:state.presenter.index,before:beforePreviewCursor,open:isPresenterOutputWindowOpen()})')
   assert '선택 화면' in page.locator('#prepared-preview-fixture .svc-presenter-live-panel').inner_text()
   page.evaluate('''()=>{
    const live=presenterControllerIsLive;presenterControllerIsLive=()=>true;
    try { check(presenterControlPreviewIndex('cards-service',state.presenter.slides,5)===5,'offline selection replaced the live preview index'); }
    finally { presenterControllerIsLive=live; }
    const options={active:true,outputOpen:true};
    check(presenterLiveStatusPreviewSlide(state.presenter.slides,5,options)===state.presenter.slides[5],'live preview changed to selection');
    state.presenter.safetyBlank=true;check(presenterLiveStatusPreviewSlide(state.presenter.slides,5,options).id==='presenter:safety-blank','live blackout lost');state.presenter.safetyBlank=false;
   }''')
   page.evaluate('document.getElementById("prepared-preview-fixture").remove()')
   page.evaluate('''()=>{
    window.root=document.createElement('main');document.body.append(root);
    window.cardPayload=()=>({serviceId:'cards-service',slides:state.presenter.slides,index:state.presenter.index,pptxProgress:state.presenter.pptxProgress});
    publishPresenterState=()=>renderPresenterKeynoteHtmlOutput(root,cardPayload());
    root._onKeynoteAcknowledgement=()=>queueMicrotask(()=>adoptPresenterKeynoteHtmlMetadata(root._keynoteHtmlMetadata));
    state.presenter.index=cardIndexes()[11];state.presenter.pptxProgress=null;publishPresenterState();
   }''')
   page.wait_for_function('root._keynoteHtml?.initialized && state.presenter.pptxProgress?.checkpoint?.slide===11')
   frame=page.frames[-1];assert frame.evaluate('__mindexKeynoteController.currentSceneIndex')==12
   page.evaluate('window.sameKeyFrame=root._keynoteHtml.frame;runPresenterAction("jump","cards-service",{index:cardIndexes()[0],scroll:false})')
   page.wait_for_function('state.presenter.pptxProgress?.checkpoint?.slide===0 && !root._keynoteHtml.selecting')
   assert page.evaluate('root._keynoteHtml.frame===sameKeyFrame')
   page.evaluate('runPresenterAction("next","cards-service",{scroll:false})')
   page.wait_for_function('!state.presenter.pptxProgress?.command && state.presenter.pptxProgress?.checkpoint?.phase==="final"')
   assert page.evaluate('state.presenter.index===cardIndexes()[0]')
   page.evaluate('runPresenterAction("next","cards-service",{scroll:false})')
   page.wait_for_function('state.presenter.index===cardIndexes()[1] && !state.presenter.pptxProgress?.command')
   assert frame.evaluate('__mindexKeynoteController.jumps')==2, 'metadata card sync jumped/replayed'
   # A repeated user selection resets that page, while repeated rendering does not.
   page.evaluate('runPresenterAction("jump","cards-service",{index:cardIndexes()[1],scroll:false})')
   page.wait_for_function('state.presenter.pptxProgress?.checkpoint?.scene===2 && state.presenter.pptxProgress?.checkpoint?.phase==="initial"')
   before=frame.evaluate('__mindexKeynoteController.jumps')
   page.evaluate('publishPresenterState();publishPresenterState()');assert frame.evaluate('__mindexKeynoteController.jumps')==before
   # Select twice without waiting: only the newest target owns subsequent metadata.
   page.evaluate('runPresenterAction("jump","cards-service",{index:cardIndexes()[3],scroll:false});runPresenterAction("jump","cards-service",{index:cardIndexes()[17],scroll:false})')
   page.wait_for_function('state.presenter.pptxProgress?.checkpoint?.slide===17 && !root._keynoteHtml.selecting')
   assert page.evaluate('state.presenter.index===cardIndexes()[17] && root._keynoteHtml.frame===sameKeyFrame')
   # The real output checkpoint survives a fresh frame; no new native next is replayed.
   page.evaluate('window.cardSaved=structuredClone(state.presenter.pptxProgress);releasePresenterKeynoteHtmlOutput(root);state.presenter.pptxProgress=cardSaved;publishPresenterState()')
   page.wait_for_function('root._keynoteHtml?.initialized && state.presenter.pptxProgress?.checkpoint?.slide===17')
   frame=page.frames[-1];assert frame.evaluate('__mindexKeynoteController.advances')==0
   page.evaluate('runPresenterAction("jump","cards-service",{index:cardIndexes()[23],scroll:false})')
   page.wait_for_function('state.presenter.pptxProgress?.checkpoint?.slide===23 && !root._keynoteHtml.selecting')
   last=page.evaluate('state.presenter.index');page.evaluate('runPresenterAction("next","cards-service",{scroll:false})')
   page.wait_for_function('!root._keynoteHtml')
   assert page.evaluate('state.presenter.index')==last+1
   page.evaluate('''async()=>{
    const asset=cardAsset.keynoteHtml,key=asset.url+'|'+asset.sha256;
    const saved=presenterKeynoteHtmlManifests.get(key);
    check(saved.value&&!saved.watchers.size,'settled manifest retained clients');
    const pending={watchers:new Map()};
    presenterKeynoteHtmlManifests.set('pending',pending);
    for(let i=0;i<30;i++)presenterKeynoteHtmlManifests.set('old'+i,{value:cardManifest});
    trimKeynoteManifests('old29');
    check(presenterKeynoteHtmlManifests.size===12&&presenterKeynoteHtmlManifests.get(key)===saved,'lost active deck or retained old decks');
    check(presenterKeynoteHtmlManifests.get('pending')===pending,'pending manifest evicted');
    for(let i=0;i<200;i++)rememberKeynoteReconnect('retry'+i);
    check(presenterKeynoteHtmlReconnects.size===128&&presenterKeynoteHtmlReconnects.has('retry199'),'reconnect retention');
   }''')
   assert not errors,errors
   print('PASS',engine,'24 common cards, offline selection, exact native jump/build sync, one frame, races, restore, last-build handoff and memo preservation',flush=True)
   browser.close()
finally:server.shutdown()
