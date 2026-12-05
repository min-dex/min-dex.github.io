"""Left preparation editor and sticky tools preserve editing and output ownership."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
out=Path('/tmp/mindex-left-input');out.mkdir(exist_ok=True)
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   try:
    page=browser.new_page(viewport={'width':1440,'height':900})
    page.clock.set_fixed_time(datetime(2026, 11, 29, 0, tzinfo=timezone.utc))
    page.add_init_script('window.open=()=>null')
    page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc and r.request.method in ('GET','HEAD') else r.abort())
    page.route('**/mindex-release.json*',lambda r:r.fulfill(json={'version':'inline-source-test'}))
    page.goto(url+'?mindexSmokeRaw=1');page.wait_for_function("typeof setPresenterSidebarContent==='function' && !document.body.classList.contains('ui-booting')")
    page.evaluate('''()=>{
      const sid='focus-fixture';state.client={};state.serviceError='';state.connectionError='';
      state.services=[{id:sid,type_id:'fixture',date:'2026-10-25',title:'주일예배'}];
      state.serviceTypes=[{id:'fixture',name:'주일예배'}];
      state.serviceItems={[sid]:Array.from({length:12},(_,i)=>'설교 제목 '+i).map((title,i)=>({id:'focus-'+i,service_id:sid,label:'설교',raw_title:title,sort_order:i+1,_worshipSectionKey:'sermon',_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'title',inputMode:'manual',outputMode:'title'})}))};
      state.loadedWorshipServiceIds=new Set([sid]);state.selectedServiceId=sid;state.module='presenter';document.body.dataset.module='presenter';state.loading=false;
      renderServiceList();renderPresenterDetail();
      window.focusDraft=document.querySelector('[data-service-item-field=raw_title]');focusDraft.value='아직 저장하지 않은 제목';
      window.focusBoard=document.querySelector('.svc-slide-board');
      window.focusAudio={currentTime:42,paused:false};state.serviceMusic.audio=focusAudio;
      state.serviceMusic.playing=true;state.serviceMusic.sourceKey='fixture.wav';state.serviceMusic.ownerServiceId=sid;
      state.serviceMusic.mode='presenter-audio';state.serviceMusic.timingGroupId='group';state.serviceMusic.autoSyncSuspended=true;
      window.focusItems=JSON.stringify(state.serviceItems);
    }''')
    page.locator('[data-presenter-inline-toggle]').first.click()
    field=page.locator('.service-sidebar--presenter [data-presenter-preparation-field]').first
    field.fill('추가 입력 보존')
    field.focus()
    page.evaluate("""()=>{
      window.orderField=document.activeElement;orderField.setSelectionRange(2,4);
      orderField.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true,data:'보'}));
      window.outputBefore=JSON.stringify(state.presenter);
      window.musicBefore={audio:state.serviceMusic.audio,time:state.serviceMusic.audio.currentTime};
      renderServiceList();renderPresenterDetail();renderPresenterControlState(state.selectedServiceId);
      if(document.activeElement!==orderField||orderField.value!=='추가 입력 보존'||orderField.selectionStart!==2||orderField.selectionEnd!==4)throw Error('refresh lost focused IME input');
      if(document.querySelectorAll('.svc-presenter-input-rail').length!==1||refs.rightSidebar.querySelector('[data-presenter-preparation-field]'))throw Error('duplicated editor');
      if(!JSON.stringify(presenterPreparationDraftForService(state.selectedServiceId)).includes('추가 입력 보존'))throw Error('draft root omitted left sidebar');
      if(JSON.stringify(state.presenter)!==outputBefore||state.serviceMusic.audio!==musicBefore.audio||state.serviceMusic.audio.currentTime!==musicBefore.time)throw Error('output changed');
      orderField.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'보존'}));
    }""")
    page.evaluate("""()=>{
      setPresenterThumbLevel('1');
      const pane=refs.detailPane;
      pane.scrollTop=400;
      const snapshot=capturePresenterViewportSnapshot();
      const root=document.getElementById('servicePresenterControls');
      const anchor=presenterViewportRestoreTarget(root,snapshot);
      if(!anchor)throw Error('No slide anchor for view-size test');
      const oldTop=anchor.getBoundingClientRect().top;
      const oldScroll=pane.scrollTop;
      setPresenterThumbLevel('2');
      if(Math.abs(anchor.getBoundingClientRect().top-oldTop)>1||pane.scrollTop===oldScroll)throw Error('Slide moved during size change');
      if(root.querySelector('.svc-slide-board').getAttribute('aria-label')!=='슬라이드 목록')throw Error('Missing Korean slide-list name');
      if(JSON.stringify(state.presenter)!==outputBefore||orderField.value!=='추가 입력 보존')throw Error('Size change affected output or draft');
      setPresenterThumbLevel('1');
      pane.scrollTop=0;
    }""")
    for theme in ('dark','light'):
     page.evaluate('(theme)=>applyTheme(theme)',theme)
     for width in (1440,1000,700):
      page.set_viewport_size({'width':width,'height':900})
      # Initial render/resize restores the previous viewport on its next frame.
      # Finish that lifecycle before starting the independent scroll assertion.
      page.evaluate('''async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}''')
      if width >= 1000:
       page.evaluate("""()=>{
         refs.detailPane.scrollTop=0;
         const pane=refs.detailPane.getBoundingClientRect(),bar=document.querySelector('.svc-presenter-toolbar').getBoundingClientRect();
         if(Math.abs(bar.top-pane.top-parseFloat(getComputedStyle(refs.detailPane).paddingTop))>1)throw Error('toolbar initial position differs from pinned position '+JSON.stringify({pane:pane.top,bar:bar.top,scroll:refs.detailPane.scrollTop,padding:getComputedStyle(refs.detailPane).paddingTop,prev:document.querySelector('.svc-presenter-toolbar').previousElementSibling?.className}));
       }""")
      page.evaluate("""()=>{
        const toolbar=document.querySelector('.svc-presenter-toolbar');
        const tc=getComputedStyle(toolbar),pc=getComputedStyle(refs.detailPane);
        if(Math.abs(parseFloat(tc.paddingBottom)-parseFloat(tc.paddingTop)-parseFloat(pc.paddingTop))>1)throw Error('toolbar visible insets differ '+JSON.stringify({width:innerWidth,bottom:tc.paddingBottom,top:tc.paddingTop,pane:pc.paddingTop}));
        const card=document.querySelector('.service-sidebar-presenter-context');
        if(card){const cs=getComputedStyle(card);if(cs.paddingTop!==cs.paddingBottom)throw Error('service card insets differ');}
        const rail=document.querySelector('.svc-presenter-input-rail');
        if(rail.scrollWidth>rail.clientWidth+1)throw Error('left editor overflow');
        for(const field of rail.querySelectorAll('[data-presenter-preparation-field]')) {
          const css=getComputedStyle(field);
          if(css.paddingLeft!=='10px'||css.paddingRight!=='10px')throw Error('input lacks balanced 10px padding');
        }
        for(const row of refs.songList.querySelectorAll('.service-outline-row')) {
          const css=getComputedStyle(row);
          if(parseFloat(css.paddingLeft)<10||parseFloat(css.paddingRight)<10)throw Error('outline label touches selected background');
        }
        if(document.activeElement!==orderField||orderField.value!=='추가 입력 보존'||orderField.selectionStart!==2)throw Error('resize lost focus');
        const pane=refs.detailPane;
        if(getComputedStyle(pane).overflowY==='visible')window.scrollTo(0,document.querySelector('.svc-presenter-toolbar').getBoundingClientRect().top+window.scrollY+100);
        else {pane.scrollTop=300;if(pane.scrollTop<1)throw Error('fixture has no scrollable board');}
      }""")
      page.wait_for_timeout(50)
      mask_probe=page.evaluate(r"""()=>{
        const pane=refs.detailPane,bar=document.querySelector('.svc-presenter-toolbar');
        const r=bar.getBoundingClientRect(),p=pane.getBoundingClientRect();
        const expected=getComputedStyle(pane).overflowY==='visible'?0:p.top+parseFloat(getComputedStyle(pane).paddingTop);
        if(getComputedStyle(bar).position!=='sticky'||Math.abs(r.top-expected)>1)throw Error('toolbar not pinned '+JSON.stringify({top:r.top,pane:p.top,scroll:pane.scrollTop}));
        if(r.right>p.right+1)throw Error('toolbar overflow');
        const mask=getComputedStyle(bar,'::before');
        const paneColor=getComputedStyle(pane).backgroundColor;
        const workspace=pane.closest('.workspace');
        const snow=getComputedStyle(workspace,'::before').animationName==='christmas-controller-snow';
        const backdrop=snow && paneColor==='rgba(0, 0, 0, 0)' ? getComputedStyle(workspace).backgroundColor : paneColor;
        const gap=getComputedStyle(pane).overflowY==='visible'?0:Math.max(0,r.top-p.top);
        if(mask.content==='none'||parseFloat(mask.height)<gap||mask.backgroundColor!==backdrop||!/^rgb\(/.test(backdrop))throw Error('sticky tools lost their opaque backdrop '+JSON.stringify({gap,background:mask.backgroundColor,backdrop}));
        if(gap>2)return {x:Math.floor((r.left+r.right)/2),y:Math.floor(r.top-gap/2),color:backdrop.match(/\d+/g).map(Number)};
        return null;
      }""")
      if mask_probe:
       pixel=page.screenshot(clip={'x':mask_probe['x'],'y':mask_probe['y'],'width':1,'height':1})
       assert Image.open(BytesIO(pixel)).convert('RGB').getpixel((0,0)) == tuple(mask_probe['color']), (engine,theme,width,mask_probe)
      page.evaluate('refs.detailPane.scrollTop=0;window.scrollTo(0,0)')
      if width >= 1000:
       for level in ('0','1','2'):
        page.locator('[data-presenter-thumb-level="'+level+'"]').click()
        page.evaluate("async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}")
        page.evaluate("""()=>{
          restorePresenterViewportSnapshot(capturePresenterViewportSnapshot(state.selectedServiceId));
          refs.songList.querySelector('[data-service-outline-slide][data-service-outline-item-index="3"]').click();
        }""")
        page.evaluate("async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))}")
        page.evaluate("""()=>{
          const bar=document.querySelector('.svc-presenter-toolbar').getBoundingClientRect();
          const group=document.querySelector('.svc-board-subgroup[data-service-item-index="3"]');
          const first=group.querySelector('[data-service-item-field]');
          if(group.getBoundingClientRect().top<bar.bottom+10||first&&first.getBoundingClientRect().top<bar.bottom)throw Error('outline heading/input covered by toolbar');
          if(JSON.stringify(state.presenter)!==outputBefore||state.serviceMusic.audio!==musicBefore.audio||musicBefore.audio.currentTime!==42)throw Error('outline affected live media');
          if(orderField.value!=='추가 입력 보존')throw Error('outline lost draft');
        }""")
       order=page.locator('.service-sidebar--presenter [data-presenter-preparation-field]').first
       order.focus()
       page.evaluate("orderField.setSelectionRange(2,4)")
      page.screenshot(path=str(out/f'{engine}-{theme}-{width}.png'))
    page.evaluate("""()=>{
      const input=orderField;input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true}));
      if(JSON.stringify(state.presenter)!==outputBefore)throw Error('IME Enter changed output');
      state.presenter.viewServiceId=state.selectedServiceId;state.presenter.serviceId='separate-live-service';state.presenter.index=7;
      state.presenter.slides=[{id:'live-pptx',type:'pptx',pageIndex:7}];
      state.presenter.outputWindow={closed:false};
      const before=JSON.stringify(state.presenter);
      refs.songList.querySelector('[data-service-outline-item-index]')?.click();
      if(JSON.stringify(state.presenter)!==before)throw Error('outline click changed output');
      orderField.focus();renderPresenterControlState(state.selectedServiceId);
      if(JSON.stringify(state.presenter)!==before||state.serviceMusic.audio!==musicBefore.audio||musicBefore.audio.currentTime!==musicBefore.time)throw Error('browse refresh changed other service output/media');
    }""")
    page.set_viewport_size({'width':1440,'height':900})
    page.evaluate("""()=>{
      const sid=state.selectedServiceId;
      canUseClientData=()=>false;songCatalogLoaded=true;
      preparePresenterService(sid);
      state.presenter.index=2;
      window.onAirDeck=state.presenter.slides;
      const build=buildServicePresenterSlides;
      buildServicePresenterSlides=(...args)=>[
        {...onAirDeck[0],id:'inserted-before-live',elementId:'inserted-before-live'},...build(...args)
      ];
      state.presenter.sourceSignature='before-insertion';
    }""")
    row=page.locator('#songList .service-outline-row--section[data-service-outline-item-index="3"]')
    row.click()
    assert page.evaluate('state.presenter.index===2 && state.presenter.slides===onAirDeck && state.selectedServiceItemIndex===3')
    target=page.evaluate('state.presenterBoardSelection.indexes[0]')
    assert isinstance(target,int) and target!=2
    row.dblclick()
    assert page.evaluate('state.presenter.index')==target
    for height in (600,900):
     result=page.evaluate('''height=>{
       const service={id:'order-layout-fixture',type_id:'fixture',date:'2026-10-25',title:'다니엘기도회'};
       const host=document.createElement('div');
       host.className='song-list';
       host.style.cssText=`position:fixed;top:0;left:0;width:260px;height:${height}px`;
       document.body.append(host);
       state.loadedWorshipServiceIds.add(service.id);
       function layout(count){
        state.serviceItems[service.id]=Array.from({length:count},(_,i)=>({
          id:'order-'+i,service_id:service.id,label:['준비','공동기도','자율기도'][i%3],
          raw_title:'예배 순서 '+i,sort_order:i+1,_worshipSectionId:'section-'+i,
          _worshipElementTemplateModified:true,
          memo:serializeServiceItemMemo({elementType:'title',inputMode:'manual',outputMode:'title'}),
        }));
        host.innerHTML=renderPresenterSidebar('',[],service,renderServiceCurrentSidebar(service,[]));
        return host.querySelector('.svc-presenter-input-rail');
       }
       try{
        const short=layout(3),list=short.querySelector('.service-outline-list');
        const first=list.firstElementChild.getBoundingClientRect();
        const last=list.lastElementChild.getBoundingClientRect();
        const headings=Array.from(list.querySelectorAll('.service-outline-row--section'));
        const compact=headings.length===3 && headings.every(row=>row.offsetHeight<=40);
        const groups=Array.from(list.children,group=>group.getBoundingClientRect());
        const gap=parseFloat(getComputedStyle(list).rowGap);
        const normalGaps=groups.slice(1).every((group,i)=>Math.abs(group.top-groups[i].bottom-gap)<=1);
        const topAligned=Math.abs(first.top-short.getBoundingClientRect().top)<=1;
        const spare=short.getBoundingClientRect().bottom-last.bottom;
        const long=layout(40),card=host.querySelector('.service-sidebar-presenter-context');
        const cardTop=card.getBoundingClientRect().top;
        long.scrollTop=long.scrollHeight;
        return {compact,normalGaps,topAligned,spare,scroll:long.scrollTop,cardShift:card.getBoundingClientRect().top-cardTop};
       }finally{
        delete state.serviceItems[service.id];
        state.loadedWorshipServiceIds.delete(service.id);
        host.remove();
       }
     }''',height)
     assert result['compact'] and result['normalGaps'] and result['topAligned'] and result['spare']>100,(engine,height,result)
     assert result['scroll']>0 and abs(result['cardShift'])<1,(engine,height,result)
     print(engine,height,'PASS compact short order and fixed card while long order scrolls',flush=True)
    print(engine,'PASS left single editor, IME/selection/draft, themes/widths, sticky tools and output/audio preservation',flush=True)
    page.unroute_all(behavior='wait')
   finally:browser.close()
finally:server.shutdown()
