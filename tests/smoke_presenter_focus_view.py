"""Offline focused layout: state and draft preservation, no native output windows."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from pathlib import Path
from urllib.parse import urlsplit
from smoke_app import start_local_app_server, sync_playwright, launch_chromium

server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   try:
    page=browser.new_page(viewport={'width':1440,'height':1000})
    page.add_init_script('window.open=()=>null')
    page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc and r.request.method in ('GET','HEAD') else r.abort())
    page.route("**/mindex-release.json*",lambda r:r.fulfill(json={"version":"inline-source-test"}))
    page.goto(url)
    page.wait_for_function("typeof syncPresenterFocusView==='function' && !document.body.classList.contains('ui-booting')")
    page.evaluate('''()=>{
      const sid='focus-fixture';state.client={};state.serviceError='';state.connectionError='';
      state.services=[{id:sid,type_id:'fixture',date:'2026-10-25',title:'주일예배'}];
      state.serviceTypes=[{id:'fixture',name:'주일예배'}];
      state.serviceItems={[sid]:['첫 번째','두 번째','마지막'].map((title,i)=>({id:'focus-'+i,service_id:sid,label:'설교',raw_title:title,sort_order:i+1,_worshipSectionKey:'sermon',_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'title',inputMode:'manual',outputMode:'title'})}))};
      state.loadedWorshipServiceIds=new Set([sid]);state.selectedServiceId=sid;state.module='presenter';document.body.dataset.module='presenter';state.loading=false;
      renderServiceList();renderPresenterDetail();
      window.focusDraft=document.querySelector('[data-service-item-field=raw_title]');focusDraft.value='아직 저장하지 않은 제목';
      window.focusBoard=document.querySelector('.svc-slide-board');
      window.focusAudio={currentTime:42,paused:false};state.serviceMusic.audio=focusAudio;
      state.serviceMusic.playing=true;state.serviceMusic.sourceKey='fixture.wav';state.serviceMusic.ownerServiceId=sid;
      state.serviceMusic.mode='presenter-audio';state.serviceMusic.timingGroupId='group';state.serviceMusic.autoSyncSuspended=true;
      window.focusItems=JSON.stringify(state.serviceItems);
    }''')
    assert page.get_by_role('button',name='슬라이드 보기',exact=True).count()==1
    assert page.get_by_role('button',name='발표자 보기',exact=True).count()==1
    page.evaluate("""()=>{
      const original=window.MINDEX_SERVER_STORAGE;
      const writes=[];window.MINDEX_SERVER_STORAGE={queue:(...args)=>{writes.push(args);return true;}};
      try {
        const toggle=document.querySelector('[data-presenter-inline-toggle]');
        const body=document.getElementById(toggle.getAttribute('aria-controls'));
        if(body.hidden)toggle.click();
        checkOpenEditor(toggle);
        const field=body.querySelector('input,textarea');
        const before=field.value;field.value='접어도 유지되는 입력';
        toggle.click();
        if(!body.hidden || toggle.getAttribute('aria-expanded')!=='false')throw Error('collapse failed');
        if(presenterInlineInputViews.get(presenterInlineInputKey(toggle.dataset.serviceId,toggle.dataset.presenterInlineToggle))!==false)throw Error('rerender lost collapse state');
        toggle.click();
        if(body.hidden || body.querySelector('input,textarea')!==field || field.value!=='접어도 유지되는 입력')throw Error('disclosure lost draft');
        checkOpenEditor(toggle);
        if(writes.length)throw Error('view-only disclosure wrote server preference');
        field.value=before;
      } finally {window.MINDEX_SERVER_STORAGE=original;}
      function checkOpenEditor(toggle){
        if(!toggle.querySelector('svg[data-lucide="pencil"]'))throw Error('outline edit icon missing');
        toggle.style.transition='none';
        const open=getComputedStyle(toggle).color;
        toggle.setAttribute('aria-expanded','false');
        const closed=getComputedStyle(toggle).color;
        toggle.setAttribute('aria-expanded','true');
        toggle.style.removeProperty('transition');
        if(open===closed)throw Error('no visual distinction for the open editor');
      }
    }""")
    page.evaluate('renderGlobalPlaybackControls()')
    page.wait_for_selector('#remotePanelBtn',state='attached')
    for width in (1440,390):
      page.set_viewport_size({'width':width,'height':1000})
      remote=page.locator('#monitorPanelBtn')
      music=page.locator('[data-presenter-music-manager]')
      assert remote.is_visible() and music.is_visible()
      assert page.locator('[data-presenter-remote]').is_hidden()
      assert not page.locator('.global-playback-trigger').is_visible()
      assert music.evaluate('e=>e.getBoundingClientRect().height')==35
      remote.click();page.click('#remotePanelBtn');assert page.locator('.remote-panel').is_visible()
      assert 'PC에서 예배 화면을 열면 코드가 표시됩니다.' in page.locator('[data-remote-status]').text_content()
      page.keyboard.press('Escape')
      page.locator('.remote-panel').wait_for(state='hidden',timeout=2000)
      music.click();assert page.locator('#globalPlaybackPanel').is_visible()
      page.keyboard.press('Escape')
      assert music.evaluate('e=>e===document.activeElement')
    page.set_viewport_size({'width':1440,'height':1000})
    toggle=page.locator('[data-presenter-focus-toggle=focus]')
    toggle.click()
    assert page.locator('[data-presenter-focus-panel]').is_visible()
    assert page.locator('#monitorPanelBtn').is_visible() and page.locator('#refreshDataBtn').is_visible()
    assert page.locator('.global-playback-trigger').is_visible()
    assert not page.locator('.svc-source-panel').is_visible()
    assert page.evaluate("focusDraft===document.querySelector('[data-service-item-field=raw_title]') && focusDraft.value==='아직 저장하지 않은 제목' && focusAudio===state.serviceMusic.audio && focusAudio.currentTime===42 && focusItems===JSON.stringify(state.serviceItems)")
    assert '자동 넘김 해제' in page.locator('[data-focus-music-status]').inner_text(), page.evaluate("({label:document.querySelector('[data-focus-music-status]').textContent,selected:state.selectedServiceId,owner:state.serviceMusic.ownerServiceId,source:state.serviceMusic.sourceKey,mode:state.serviceMusic.mode,group:state.serviceMusic.timingGroupId,suspended:state.serviceMusic.autoSyncSuspended})")
    assert page.locator('[data-focus-music-label]').inner_text() == '일시정지 · P'
    assert page.locator('[data-audio-sync-status]').text_content() == '자동 넘김 해제'
    states=page.evaluate('''()=>{
      const music=state.serviceMusic, p=state.presenter;
      const original=p.slides[p.index], previousServiceId=p.serviceId;
      p.serviceId=state.selectedServiceId;
      p.slides[p.index]={...original,syncTimeline:{localTiming:true,groupId:music.timingGroupId,audioSrc:music.sourceKey,start:0}};
      music.autoSyncSuspended=false;
      const status=()=>{syncPresenterFocusMusic();return document.querySelector('[data-audio-sync-status]').textContent;};
      const following=status();
      p.safetyBlank=true;
      const blank=status();
      p.safetyBlank=false;
      music.playing=false;
      const paused=status();
      music.playing=true;music.autoSyncSuspended=true;p.slides[p.index]=original;p.serviceId=previousServiceId;syncPresenterFocusMusic();
      return [following,blank,paused];
    }''')
    assert states == ['음원 재생 중 · 자동 넘김','음원 재생 중 · 자동 넘김 대기','동기화 음원 일시정지']
    assert page.evaluate('''()=>{const b=document.querySelector('[data-focus-music="toggle"]');const text=b.firstChild;syncPresenterFocusMusic();return text===b.firstChild}''')
    for playing,pending,icon in ((False,False,'play'),(True,False,'pause'),(False,True,'loader-circle')):
      page.evaluate('([playing,pending])=>{state.serviceMusic.playing=playing;state.serviceMusic.pending=pending;syncPresenterFocusMusic()}',[playing,pending])
      assert page.locator(f'[data-focus-music="toggle"] svg.lucide-{icon}').count()==1
      assert page.evaluate("""()=>{const b=document.querySelector('[data-focus-music="toggle"]'),i=b.firstChild,l=b.lastChild;syncPresenterFocusMusic();return i===b.firstChild&&l===b.lastChild}""")
    page.evaluate('state.serviceMusic.playing=true;state.serviceMusic.pending=false;syncPresenterFocusMusic()')
    page.evaluate('window.focusOriginalMusicAction=runServiceMusicAction;runServiceMusicAction=(action,binding)=>{window.focusMusicCall={action,binding}}')
    page.locator('[data-focus-music="toggle"]').click()
    assert page.evaluate("focusMusicCall.action==='toggle' && focusMusicCall.binding.serviceMusicServiceId==='focus-fixture'"), page.evaluate("JSON.stringify(focusMusicCall)")
    page.locator('[data-focus-music="stop"]').click()
    assert page.evaluate("focusMusicCall.action==='stop'")
    page.evaluate('runServiceMusicAction=focusOriginalMusicAction')
    page.evaluate('''()=>{
      const sid=state.selectedServiceId;state.presenter.serviceId=sid;state.presenter.slides=presenterSlidesForService(sid);state.presenter.index=0;
      state.presenter.outputWindow={closed:false};syncPresenterFocusView();
    }''')
    page.evaluate('renderPresenterControlState()')
    assert '현재 송출' in page.locator('.svc-focus-screens').inner_text()
    assert page.evaluate("getComputedStyle(document.querySelector('.svc-slide-thumb-wrap.active .svc-slide-thumb-meta'),'::before').content") == '"송출"'
    page.evaluate("state.presenterBoardSelection={serviceId:state.selectedServiceId,elementKey:presenterSlideElementGroupKey(state.presenter.slides[2]),indexes:[2]};renderPresenterControlState()")
    assert page.evaluate("getComputedStyle(document.querySelector('.svc-slide-thumb-wrap.selected:not(.active) .svc-slide-thumb-meta'),'::before').content") == '"선택"'
    assert page.locator('.svc-focus-panel [data-presenter-action="emergency"]').count() == 0
    assert page.evaluate("state.serviceMusic.audio===focusAudio && focusAudio.currentTime===42 && !focusAudio.paused && focusItems===JSON.stringify(state.serviceItems) && focusDraft.value==='아직 저장하지 않은 제목'")

    page.evaluate('state.presenter.safetyBlank=true;syncPresenterFocusView()')
    assert '암전' in page.locator('.svc-focus-screens').inner_text()
    page.evaluate('state.presenter.safetyBlank=false;state.presenter.index=state.presenter.slides.length-1;syncPresenterFocusView()')
    assert '다음 슬라이드 없음' in page.locator('.svc-focus-screens').inner_text()
    page.evaluate('state.presenter.outputWindow.closed=true;state.presenterBoardSelection={serviceId:state.selectedServiceId,indexes:[2]};syncPresenterFocusView()')
    assert '첫 번째' in page.locator('.svc-focus-preview').first.inner_text()
    assert '송출 대기' in page.locator('.svc-focus-preview').first.inner_text()
    page.evaluate('state.presenter.outputWindow.closed=false;syncPresenterFocusView()')
    for width in (1440,1100,800,390):
     page.set_viewport_size({'width':width,'height':1000})
     page.wait_for_timeout(100)
     assert page.locator('.svc-focus-panel').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
    page.set_viewport_size({'width':1440,'height':1000})
    page.evaluate('''()=>{
      const before=refs.detailPane.scrollTop;
      const thumbs=[...document.querySelectorAll('.svc-slide-thumb-wrap')];
      const top=thumbs[0].getBoundingClientRect().top;
      if(!thumbs.every(t=>Math.abs(t.getBoundingClientRect().top-top)<1))throw Error('slides wrap instead of one row');
      if(focusBoard.scrollHeight>focusBoard.clientHeight+1)throw Error('vertical filmstrip overflow');
      scrollPresenterBoardToIndex(state.selectedServiceId,state.presenter.slides.length-1,{force:true});
      if(refs.detailPane.scrollTop!==before)throw Error('focus screen scrolled away');
      if(document.querySelector('.svc-slide-board').scrollLeft<=0)throw Error('filmstrip did not follow target');
      state.presenter.index=0;syncPresenterFocusView();
      scrollPresenterBoardToIndex(state.selectedServiceId,0,{force:true});
    }''')
    Path('output/presenter-focus').mkdir(parents=True,exist_ok=True)
    page.screenshot(path=f'output/presenter-focus/{engine}.png')
    page.locator('[data-presenter-focus-toggle=basic]').click()
    assert page.locator('.svc-source-panel').count()==0
    assert page.evaluate("focusBoard===document.querySelector('.svc-slide-board') && focusDraft.value==='아직 저장하지 않은 제목' && focusAudio.currentTime===42 && state.serviceMusic.playing && state.serviceMusic.autoSyncSuspended && focusItems===JSON.stringify(state.serviceItems)")
    page.evaluate("window.originalManagedVideo=presenterManagedVideoState;presenterManagedVideoState=()=>({status:'paused',ready:true});renderGlobalPlaybackControls()")
    for theme in ('light','dark'):
     page.evaluate('(theme)=>{document.body.dataset.theme=theme}',theme)
     for view in ('basic','focus'):
      page.locator(f'[data-presenter-focus-toggle={view}]').click()
      assert page.locator(f'[data-presenter-focus-toggle={view}]').get_attribute('aria-pressed')=='true'
      if view=='focus': assert page.locator('[data-presenter-focus-panel]').get_attribute('aria-label')=='발표자 보기'
      page.locator('.svc-presenter-side-panel .svc-presenter-top').wait_for(state='visible' if view=='basic' else 'hidden')
      page.locator(f'[data-presenter-focus-toggle={view}]').click()
      assert page.locator(f'[data-presenter-focus-toggle={view}]').get_attribute('aria-pressed')=='true'
      page.locator('.svc-presenter-side-panel .svc-presenter-top').wait_for(state='visible' if view=='basic' else 'hidden')
      assert page.evaluate("focusBoard===document.querySelector('.svc-slide-board') && focusDraft.value==='아직 저장하지 않은 제목' && focusAudio.currentTime===42")
      for width in (1440,1100,800,390):
       page.set_viewport_size({'width':width,'height':1000})
       page.wait_for_timeout(100)
       previews=page.locator('.svc-presenter-live-preview' if view=='basic' else '.svc-focus-preview .svc-slide-thumb-frame')
       assert previews.evaluate_all("""els=>{
         const visible=els.map(e=>e.getBoundingClientRect()).filter(rect=>rect.width>0&&rect.height>0);
         return visible.length>0&&visible.every(r=>r.left>=-1&&r.right<=innerWidth+1&&Math.abs(r.height-r.width*9/16)<2);
       }"""), (engine,view,width)
       if view=='basic' and width<=980:
        assert previews.evaluate_all('els=>els.every(e=>e.getBoundingClientRect().width<=600.1)')
       media=page.locator('[data-presenter-music-manager]') if view=='basic' else page.locator('.global-playback-trigger')
       assert media.get_attribute('aria-label')=='미디어 관리'
       assert media.locator('svg.lucide-video').count()==1
       media.click()
       panel=page.locator('#globalPlaybackPanel');assert panel.is_visible()
       assert panel.locator('h3').all_text_contents()==['음원','영상']
       assert panel.locator('[data-global-playback-action^="video-"]').evaluate_all("es=>es.every(e=>{const s=getComputedStyle(e),i=e.querySelector('svg');return s.height==='30px'&&s.paddingLeft==='10px'&&getComputedStyle(i).width==='16px'&&e.scrollWidth<=e.clientWidth+1})")
       assert panel.evaluate('e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}')
       panel.locator('[popovertargetaction="hide"]').click()

       assert page.evaluate("""()=>{
        for(const group of document.querySelectorAll('.svc-screen-management-grid')) {
         if(!group.getBoundingClientRect().width)continue;
         const controls=[...group.querySelectorAll(':scope > .svc-presenter-window-button')];
         if(controls.length!==4)return false;
         const top=controls[0].getBoundingClientRect().top;
         for(const control of controls) {
          const input=control.querySelector('input');
          if(Math.abs(control.getBoundingClientRect().top-top)>1)return false;
          if(!(input||control).getAttribute('aria-label'))return false;
          if(getComputedStyle(control.querySelector('span')).position!=='absolute')return false;
         }
        }
        return true;
       }""")
       assert page.locator('.svc-presenter-refresh-tools').evaluate_all("""groups=>groups.filter(g=>g.getBoundingClientRect().width).every(g=>{
        const buttons=[...g.querySelectorAll('button')];
        return buttons.length===2 && buttons.every(b=>b.getAttribute('aria-label') && b.getBoundingClientRect().height===35 && b.scrollWidth<=b.clientWidth+1)
          && Math.abs(buttons[0].getBoundingClientRect().top-buttons[1].getBoundingClientRect().top)<1
          && g.getBoundingClientRect().right<=innerWidth+1;
       })""")
       assert page.locator('.svc-presenter-toolbar').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
       assert page.evaluate("""()=>{
        const layout=document.querySelector('.svc-presenter-toolbar-layout');
        if(!layout)return false;
        const groups=['.svc-presenter-toolbar-start','.svc-presenter-toolbar-end','.svc-toolbar-scripture']
          .map(selector=>layout.querySelector(selector)).filter(Boolean);
        if(!groups.length||groups.some(group=>{const r=group.getBoundingClientRect();return r.left<0||r.right>innerWidth+1;}))return false;
        const orders=groups.map(group=>Number(getComputedStyle(group).order));
        if(orders.some((order,index)=>index&&order<orders[index-1]))return false;
        return [...layout.querySelectorAll('button,summary')].filter(control=>control.getBoundingClientRect().width>0)
          .every(control=>{const r=control.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;});
       }""")
       assert page.evaluate("""()=>{
        const left=document.querySelector('.module-switcher-tab').getBoundingClientRect();
        const right=document.querySelector('#themeBtn').getBoundingClientRect();
        return Math.abs(left.height-right.height)<1 && (innerWidth<=980 || Math.abs((left.top+left.height/2)-(right.top+right.height/2))<1);
       }""")
       assert page.evaluate("""()=>{const help=document.querySelector('[data-presenter-help]');if(!help||!help.getBoundingClientRect().width)return true;help.open=true;const p=help.querySelector('.svc-presenter-help-panel').getBoundingClientRect(),t=document.querySelector('.svc-presenter-toolbar').getBoundingClientRect();help.open=false;return p.left>=t.left-1&&p.right<=t.right+1;}""")
       if width<=980:
        assert page.evaluate("document.querySelector('.app-shell').scrollWidth<=innerWidth+1")
        if view=='focus':
         assert page.locator('.svc-focus-panel .svc-screen-management .svc-presenter-launch').is_visible()
        selector='.svc-presenter-side-panel [data-presenter-action]' if view=='basic' else '.svc-focus-navigation button,.svc-presenter-toolbar > .svc-output-action'
        assert page.locator(selector).evaluate_all("es=>es.filter(e=>e.getBoundingClientRect().width>0).every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})")
       if view=='focus':
        assert page.locator('.svc-focus-transport button').evaluate_all("""es=>es.every(e=>{
          const s=getComputedStyle(e),i=e.querySelector('svg.lucide'),is=i&&getComputedStyle(i);
          return s.height==='35px'&&s.padding==='0px 8px'&&s.gap==='6px'&&is?.width==='16px'&&is.height==='16px'&&is.strokeWidth==='1.5px'
            &&(!e.getClientRects().length||e.scrollWidth<=e.clientWidth+1);
        })""")
       if view=='basic':
        assert page.evaluate("""()=>{
         const music=document.querySelector('.svc-presenter-toolbar .svc-music-name');
         const apply=document.querySelector('[data-presenter-inline-apply]');
         const nav=[...document.querySelectorAll('.svc-presenter-side-panel .svc-presenter-action-group--nav .icon-btn')];
         return music.getBoundingClientRect().height===35 && getComputedStyle(music).padding==='0px 10px'
          && apply.querySelector('svg[data-lucide="save"]') && apply.getAttribute('aria-label')==='저장'
          && getComputedStyle(apply).width==='30px' && getComputedStyle(apply).height==='30px'
          && nav.length===2 && nav.every(e=>e.getBoundingClientRect().width===35 && e.getBoundingClientRect().height===35);
        }""")
        assert page.evaluate('''()=>{
         const selectors=['.module-switcher button svg.lucide','.topbar-actions button svg.lucide','.svc-presenter-toolbar button svg.lucide','.svc-presenter-toolbar summary svg.lucide','.svc-presenter-output-group svg.lucide','#servicePresenterControls .svc-board-subgroup-flow button svg.lucide','#servicePresenterControls .svc-board-subgroup-flow summary svg.lucide'];
         const icons=[...document.querySelectorAll(selectors.join(','))].filter(icon=>icon.getBoundingClientRect().width>0);
         return icons.length>=10 && icons.every(icon=>{const box=icon.getBoundingClientRect();return Math.abs(box.width-16)<.1 && Math.abs(box.height-16)<.1 && getComputedStyle(icon).strokeWidth==='1.5px';});
        }''')
        assert page.evaluate("""()=>{
         const add=document.querySelector('.svc-reference-media-quick-add > summary');
         const save=document.querySelector('.svc-board-subgroup-commit');
         const group=save.closest('.svc-board-item-commands');
         const structure=[...group.querySelectorAll('[data-presenter-inline-item-action]')];
         const styling=button=>{const s=getComputedStyle(button);return [s.borderWidth,s.borderColor,s.borderRadius,s.backgroundColor].join(' ');};
         const size=button=>{const rect=button.getBoundingClientRect();return Math.abs(rect.width-30)<1&&Math.abs(rect.height-30)<1;};
         const row=save.closest('.svc-board-subgroup');
         return structure.some(button=>button.dataset.presenterInlineItemAction==='down')
          && structure.some(button=>button.dataset.presenterInlineItemAction==='delete')
          && structure.length===row.querySelectorAll('[data-presenter-inline-item-action]').length
          && [add,save,...structure].every(button=>size(button)&&styling(button)===styling(save))
          && structure.every(button=>Math.abs(button.getBoundingClientRect().top-save.getBoundingClientRect().top)<1)
          && add.querySelector('svg[data-lucide="plus"]') && save.querySelector('svg[data-lucide="save"]')
          && add.getAttribute('aria-label').includes('추가') && save.getAttribute('aria-label')==='저장';
        }""")
        assert page.locator('.svc-source-panel,.svc-source-text').count()==0
       if width==1440:
        page.screenshot(path=f'output/presenter-focus/{engine}-{view}-{theme}.png')
    page.locator('[data-presenter-focus-toggle=basic]').click()
    for theme,width,height in ((theme,w,h) for theme in ('light','dark')
                               for w,h in ((1440,420),(390,700),(320,480),(640,360))):
     page.evaluate('(theme)=>{document.body.dataset.theme=theme}',theme)
     page.set_viewport_size({'width':width,'height':height})
     result=page.evaluate('''async()=>{
      const raf=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const rail=refs.rightSidebar, topbar=document.querySelector('.topbar');
      const sid=state.selectedServiceId;
      state.presenter.index=0;
      renderPresenterControlState(sid);
      window.scrollTo(0,0); rail.scrollTop=0;
      await raf();
      const frame=rail.querySelector('.svc-presenter-live-preview');
      const prev=rail.querySelector('[data-presenter-action="prev"]');
      const next=rail.querySelector('[data-presenter-action="next"]');
      const rect=node=>{const {x,y,width,height}=node.getBoundingClientRect();return [x,y,width,height];};
      const positions=()=>[frame,prev,next].map(rect);
      const checkVisible=()=>{
        const limit=rail.getBoundingClientRect();
        for(const node of [frame,prev,next]){
          const {left,top,right,bottom,width,height}=node.getBoundingClientRect();
          if(width<=0||height<=0||left<Math.max(0,limit.left)-1||top<Math.max(0,limit.top)-1
              ||right>Math.min(innerWidth,limit.right)+1||bottom>Math.min(innerHeight,limit.bottom)+1
              ||!node.contains(document.elementFromPoint(left+width/2,top+height/2)))
            throw Error('live control clipped: '+JSON.stringify({node:node.className,viewport:[innerWidth,innerHeight],box:rect(node),rail:rect(rail)}));
        }
      };
      const initial=positions();
      const initialRails=[topbar,rail,rail.querySelector('.svc-presenter-monitor')].map(rect);
      checkVisible();
      if(rail.hidden||Math.abs(rail.getBoundingClientRect().top-topbar.getBoundingClientRect().bottom)>1
          ||getComputedStyle(topbar).boxShadow!=='none')throw Error('output panel separated from topbar');
      state.presenter.index=2;
      renderPresenterControlState(sid,true);
      state.presenter.videoHealth={serviceId:sid,index:2,status:'error',receivedAt:Date.now()};
      syncPresenterVideoHealthControl();
      await raf();
      if(!rail.querySelector('[data-presenter-action="retry-video"]'))throw Error('missing live recovery control');
      if(rail.querySelector('[data-presenter-action="next"]')!==next)throw Error('navigation control replaced');
      rail.scrollTop=rail.scrollHeight;
      if(innerWidth<980)window.scrollTo(0,300);
      await raf();
      const shifted=positions();
      checkVisible();
      state.presenter.videoHealth=null;
      syncPresenterVideoHealthControl();
      if(!initial.every((box,i)=>box.every((value,j)=>Math.abs(value-shifted[i][j])<=1)))
        throw Error('live controls shifted: '+JSON.stringify({initial,shifted,initialRails,shiftedRails:[topbar,rail,rail.querySelector('.svc-presenter-monitor')].map(rect),scroll:rail.scrollTop,page:window.scrollY}));
      if(!rail.scrollTop)throw Error('fixture did not exercise rail scrolling');
      const footer=rail.querySelector('[data-presenter-footer]');
      const spacer=document.createElement('div');
      spacer.style.minHeight='300px';
      footer.prepend(spacer);
      rail.scrollTop=rail.scrollHeight;
      await raf();
      checkVisible();
      if(!initial.every((box,i)=>box.every((value,j)=>Math.abs(value-positions()[i][j])<=1)))
        throw Error('expanded footer moved live navigation');
      spacer.remove();
      await raf();
      return shifted;
     }''')
     assert result, (engine,width)
     page.screenshot(path=f'output/presenter-focus/{engine}-joined-live-{theme}-{width}.png')
    page.evaluate('''()=>{
     const original=state.module;
     for(const module of ['home','praise']){
      state.module=module;setRightSidebarContent("");
      if(!refs.rightSidebar.hidden||document.body.classList.contains('right-sidebar-open'))throw Error(module+' kept the worship panel');
     }
     state.module=original;renderPresenterDetail();
     if(refs.rightSidebar.hidden)throw Error('worship panel did not reopen');
    }''')
    print(engine,'PASS view switch, drafts, live output, joined panel and pinned navigation',flush=True)
   finally: browser.close()
finally:server.shutdown()
