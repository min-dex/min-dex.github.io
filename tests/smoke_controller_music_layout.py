"""Slot seek ownership and children/controller layout, offline without output."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from pathlib import Path
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1280,'height':800})
   def route(r):
    if r.request.url.startswith(url.rsplit('/',1)[0]+'/'):r.continue_()
    else:r.abort()
   page.route('**/*',route)
   page.goto(url+'?mindexSmokeRaw=1')
   page.wait_for_function("typeof renderServiceMusicPlayer==='function'&&!document.body.classList.contains('ui-booting')")
   page.evaluate('''()=>{
    state.serviceMusic.audio={currentTime:45,duration:180};state.serviceMusic.sourceKey='fixture';state.serviceMusic.ownerServiceId='owner';
    const item={id:'child',label:'찬양 1',memo:serializeServiceItemMemo({elementType:'praise',inputMode:'children_audio'})};
    const entries=[{slide:{songTimingKey:'child-key',songTimingElementId:'child',elementId:'child',songTimingEligible:true,songTimingAudio:{url:'./fixture.wav',name:'어린이부 찬양 음원'}}}];
    MindexSongTiming.statusMarkup=()=>''; // Healthy DB audio has a playback shortcut instead of a warning.
    refs.detailPane.innerHTML=`<div id="servicePresenterControls"><div id="music-layout" style="padding:20px;width:600px;max-width:100%;box-sizing:border-box"><h2>자율기도</h2>${renderServiceMusicPlayer({source:'fixture',serviceId:'owner',label:'자율기도 음악',repeatAllowed:false})}<h2>어린이부 찬양</h2><div class="svc-board-subgroup-controls">${renderPresenterBoardItemAudioControls('owner',{item,timingEntries:entries},{manager:true})}</div></div></div>`;
    refreshIcons();
    const input=document.querySelector('[data-seek-owner="owner"]');input.value=70;input.dispatchEvent(new Event('input',{bubbles:true}));
    if(state.serviceMusic.audio.currentTime!==70)throw Error('owner seek');
    state.serviceMusic.ownerServiceId='other';MindexSongTiming.updateTransport(state.serviceMusic.audio);
    if(!input.disabled||Number(input.value)!==0)throw Error('other owner leaks position');
    input.disabled=false;input.value=90;input.dispatchEvent(new Event('input',{bubbles:true}));
    if(state.serviceMusic.audio.currentTime!==70)throw Error('other owner changed position');
    MindexSongTiming.updateTransport(state.serviceMusic.audio);
   }''')
   assert page.locator('.svc-children-audio audio').count()==0, 'input must not create a separate audio clock'
   assert page.locator('.svc-children-audio [data-input-audio-controls]').count()==1
   assert page.locator('.svc-children-audio [data-song-timing-seek]').is_disabled()
   assert page.locator('.svc-children-audio [data-song-timing-clock]').inner_text()=='재생 대기'
   for theme in ('light','dark'):
    page.evaluate('(t)=>applyTheme(t)',theme)
    page.evaluate("""()=>{
      const button=document.querySelector('.svc-music-toggle'),style=()=>getComputedStyle(button);
      button.style.transition='none';
      button.disabled=false;button.setAttribute('aria-pressed','false');const normal=style().color;
      button.setAttribute('aria-pressed','true');if(style().color===normal)throw Error('pressed state missing');
      button.disabled=true;const background=style().backgroundColor;
      if(background!=='rgba(0, 0, 0, 0)'&&background!=='transparent')throw Error('disabled surface overridden');
      if(style().color===normal)throw Error('disabled ink overridden');
      button.disabled=false;button.setAttribute('aria-pressed','false');
    }""")
    page.locator('.svc-music-toggle').first.evaluate("e=>e.setAttribute('aria-pressed','true')")
    page.locator('.svc-music-toggle').first.hover()
    assert page.locator('.svc-music-toggle').first.evaluate("e=>getComputedStyle(e).borderColor===getComputedStyle(e).color")
    page.locator('.svc-music-toggle').first.evaluate("e=>e.setAttribute('aria-pressed','false')")
    page.keyboard.press('Tab')
    page.locator('.svc-music-toggle').first.focus()
    assert page.locator('.svc-music-toggle').first.evaluate('(e)=>getComputedStyle(e).outlineOffset')=='-2px'

    for width in (1000,600,390,254):
     page.locator('#music-layout').evaluate('(e,w)=>e.style.width=w+"px"',width)
     assert page.locator('#music-layout').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
     assert page.locator('.svc-children-audio').evaluate('(e)=>getComputedStyle(e).display')=='flex'
     assert page.locator('.svc-music-player--inline').first.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
     assert page.locator('.svc-children-audio').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
     assert page.locator('.svc-children-audio .svc-music-label').inner_text()=='어린이부 찬양 음원'
     assert page.locator('.svc-children-audio [data-input-audio-stop]').is_disabled()
     assert page.locator('.svc-children-audio [data-service-music-volume]').count()==1
     page.locator('.svc-music-label').first.evaluate("e=>e.textContent='A very long music filename with additional details and a long unbroken name '+ 'x'.repeat(80)")
     assert page.locator('#music-layout').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
     page.locator('.svc-music-label').first.evaluate("e=>e.textContent='자율기도 음악'")
   page.locator('#music-layout').evaluate('(e)=>e.style.width="600px"')
   if os.environ.get('MINDEX_CAPTURE_MUSIC_LAYOUT'):
    Path(os.environ['MINDEX_CAPTURE_MUSIC_LAYOUT']).mkdir(parents=True,exist_ok=True)
    page.locator('#music-layout').screenshot(path=os.environ['MINDEX_CAPTURE_MUSIC_LAYOUT']+'/'+engine+'.png')
   page.evaluate('''()=>{
    refs.detailPane.innerHTML=renderServiceMusicPlayer();
    window.bgmCalls=[];
    window.mindexElectron={bgm:async(...args)=>{bgmCalls.push(args);return true},onBgmState:f=>window.bgmStatus=f};
    state.serviceMusic.audio=null;state.serviceMusic.pending=false;state.serviceMusic.playing=false;
   }''')
   page.locator('[data-service-music-action="choose"]').click()
   pop=page.locator('.svc-bgm-panel')
   pop.locator('[data-link]').click()
   page.evaluate("()=>bgmStatus('ready')")
   pop.locator('form input').fill('https://www.youtube.com/playlist?list=PL0123456789')
   pop.locator('form button').click()
   page.evaluate("()=>bgmStatus('queued')")
   pop.locator('[data-slot="1"]').click()
   assert pop.locator('form input').input_value()==''
   pop.locator('[data-slot="0"]').click()
   assert pop.locator('form input').input_value().endswith('PL0123456789')
   pop.locator('[data-action="play"]').click()
   assert page.evaluate("bgmCalls.map(c=>c[0]).join(',')")=='open,volume,cue,play'
   page.evaluate("()=>bgmStatus('hidden')")
   assert pop.locator('[data-action="play"]').is_disabled()
   with page.expect_file_chooser():
    pop.locator('[data-file]').click()
   assert not pop.is_visible()
   page.evaluate('''()=>{
    state.module='presenter';
    window.mindexElectron.getBuildInfo=async()=>({build:{productVersion:'1.5.0',channel:'test'}});
    const btn=document.getElementById('desktopBroadcastBtn');
    btn.disabled=false;btn.onclick=()=>window.broadcastOpened=true;
    window.drawRail=id=>setRightSidebarContent(renderPresenterRightSidebar({id,type_id:'sunday-main',date:'2027-01-03'},[],false,0));
    drawRail('owner');
   }''')
   footer=page.locator('[data-presenter-footer]')
   assert footer.locator('[data-mindex-version]').inner_text()=='Mindex 1.5.0 · 테스트'
   assert footer.locator('.svc-bgm-panel').is_visible()
   pop.locator('form input').focus()
   page.evaluate("drawRail('owner')")
   assert pop.locator('form input').evaluate('e=>e===document.activeElement')
   page.evaluate("drawRail('other')")
   assert pop.locator('form input').input_value().endswith('PL0123456789')
   page.evaluate("()=>{bgmStatus('paused');document.getElementById('toastRegion').replaceChildren()}")
   for height in (960,720):
    page.set_viewport_size({'width':1280,'height':height})
    page.wait_for_timeout(300)
    assert footer.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    for end in (False,True):
     bounds=footer.evaluate('''(e,end)=>{
      const rail=e.closest('.right-sidebar'),el=e.querySelector('[data-mindex-version]');
      rail.scrollTop=end?rail.scrollHeight:0;
      const r=rail.getBoundingClientRect(),v=el.getBoundingClientRect();
      return [innerHeight-v.bottom,v.top-r.bottom,v.right-r.right,v.height];
     }''',end)
     assert all(abs(n)<1 for n in bounds[:3]) and bounds[3]>=24,(height,end,bounds)
    if os.getenv('MINDEX_RAIL_SCREEN'):
     page.locator('#mindexRightSidebar').screenshot(path=f'/tmp/mindex-rail-{engine}-{height}.png')
   footer.locator('.svc-broadcast-settings').click()
   assert page.evaluate('window.broadcastOpened && bgmCalls.length===4')
   page.evaluate("()=>bgmStatus('offline')")
   page.locator('[data-service-music-action="choose"]').click()
   assert pop.locator('[data-link]').evaluate('e=>document.activeElement===e')
   assert pop.locator('form').is_hidden()
   print('PASS',engine,'owner-bound slot seek, content-driven wrapping, both themes and 4 host widths',flush=True)
   browser.close()
finally:server.shutdown()
