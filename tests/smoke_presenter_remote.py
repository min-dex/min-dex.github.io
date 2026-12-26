"""Two isolated browser contexts through a ciphertext-only in-memory relay.
No production reads/writes, desktop windows or native fullscreen.
"""
import os,time,json
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from pathlib import Path
from urllib.parse import urlsplit
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
MOCK='''window.remoteOut=[];window.remoteChannels=[];
window.remoteClient={async rpc(name,args={}){if(name==='mindex_remote_outputs')return {data:{ok:true,outputs:[{id:'fixture-output',title:'검증 예배',device:'PC'}]}};if(name==='mindex_remote_entry')return {data:{ok:true,kind:'guest'}};if(name==='mindex_remote_output'){if(args.p_action==='register')return {data:{ok:true,id:'fixture-output',token:'22'.repeat(32),code:'0123'}};if(args.p_action==='unlink_guest')window.remoteGuestEnded=true;return {data:{ok:true,code:'0123',link:null,guest:window.remoteGuestEnded?null:{id:'fixture-guest',secret:'11'.repeat(32)}}};}if(name==='mindex_remote_guest')return {data:args.p_action==='disconnect'?{ok:true}:args.p_code==='0123'?{ok:true,ready:true,output:'fixture-output',secret:'11'.repeat(32)}:{ok:false,error:'invalid_code'}};if(name==='mindex_remote_create_code')return {data:{ok:true,code:'012345',secret:'11'.repeat(32),owner_token:'22'.repeat(32)}};if(name==='mindex_remote_claim_code')return {data:args.p_code==='012345'?{ok:true,secret:'11'.repeat(32)}:{ok:false,error:'invalid_code'}};return {data:true};},channel(topic){const c={topic,handler:null,on(t,f,h){this.handler=h;return this;},subscribe(cb){this.status=cb;setTimeout(()=>cb('SUBSCRIBED'),0);return this;},async send(m){window.remoteOut.push({topic,payload:m.payload});return 'ok';}};remoteChannels.push(c);return c;},async removeChannel(c){remoteChannels=remoteChannels.filter(x=>x!==c);}};
window.supabase={createClient:()=>window.remoteClient};
window.deliver=p=>{for(const c of remoteChannels)if(c.topic===p.topic)c.handler({payload:p.payload});};'''
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   host_context=browser.new_context(viewport={'width':1280,'height':900})
   phone_context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
   host=host_context.new_page();phone=phone_context.new_page();pages=[host,phone]
   for page in pages:
    page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc and r.request.method in ('GET','HEAD') else r.abort())
   phone.route('**/vendor/supabase-js.min.js',lambda r:r.fulfill(body=MOCK,content_type='text/javascript'))
   host.add_init_script('window.open=()=>null')
   host.goto(url);host.wait_for_function("typeof MindexRemote==='object' && !document.body.classList.contains('ui-booting')")
   host.evaluate(MOCK)
   host.evaluate('''()=>{
    state.client=remoteClient;state.selectedServiceId='remote-fixture';
    Object.assign(state.presenter,{serviceId:'remote-fixture',outputSessionId:'test-session',outputWindow:{closed:false},index:0,slides:[{title:'첫 번째',sectionLabel:'찬양',elementLabel:'찬양 1',elementTitle:'첫 곡 이름',elementId:'praise-one',body:'긴 내용 '.repeat(150)},{title:'두 번째'},{title:'마지막'}],safetyBlank:false});
    presenterControllerIsLive=()=>true;isPresenterOutputWindowOpen=()=>true;
    window.remoteCalls=[];
    runPresenterAction=(action,sid,options)=>{remoteCalls.push(action);if(action==='next')state.presenter.index=Math.min(2,state.presenter.index+1);if(action==='prev')state.presenter.index=Math.max(0,state.presenter.index-1);if(action==='jump'){state.presenter.safetyBlank=options.index===-1;state.presenter.safetyBlankMode=options.blankMode==='transparent'?'transparent':'black';if(options.index>=0)state.presenter.index=options.index;}};
    Object.assign(state.serviceMusic,{sourceKey:'fixture.wav',ownerServiceId:'remote-fixture',mode:'presenter-audio',playing:false,pending:false,fadeStop:null,autoSyncSuspended:true,timingGroupId:'group'});
    for(const s of state.presenter.slides){s.syncTimeline={groupId:'group',audioSrc:'fixture.wav',localTiming:true};s.songTimingEligible=true;}
    runServiceMusicAction=async action=>{remoteCalls.push(action);state.serviceMusic.playing=action==='toggle'?!state.serviceMusic.playing:false;};
    MindexSongTiming.resumeAutoSync=()=>{remoteCalls.push('resume');state.serviceMusic.autoSyncSuspended=false;return true;};
   }''')
   host.click('#monitorPanelBtn');host.click('#remotePanelBtn');host.wait_for_function("document.querySelector('[data-remote-code]').textContent.length>0")
   assert host.locator('.remote-panel').is_visible()
   assert host.locator('#remotePanelBtn [data-remote-button-label]').count()==0
   assert host.locator('#remotePanelBtn').get_attribute('aria-label')=='원격 연결'
   assert host.locator('[data-remote-close] svg.lucide-x').count()==1
   assert host.locator('.remote-panel').evaluate('e=>getComputedStyle(e).borderRadius')=='5px'
   assert host.locator('[data-remote-start]').count()==0
   assert host.locator('[data-remote-end]').is_visible()
   code=host.locator('[data-remote-code]').inner_text()
   phone.goto(url.replace('index.html','remote.html'))
   assert len(code)==4
   for theme in ('light','dark'):
    phone.emulate_media(color_scheme=theme)
    host.evaluate('theme=>document.body.dataset.theme=theme',theme)
    phone.wait_for_function('theme=>document.documentElement.dataset.theme===theme',arg=theme)
    keys=['--bg','--panel','--panel-2','--ink','--ink-3','--accent','--accent-ink','--r','--font-sans']
    actual=phone.evaluate('keys=>keys.map(k=>getComputedStyle(document.body).getPropertyValue(k).trim())',keys)
    expected=host.evaluate('keys=>keys.map(k=>getComputedStyle(document.body).getPropertyValue(k).trim())',keys)
    assert actual==expected,theme+' Mindex token mismatch'
    assert phone.locator('#connect').evaluate('e=>getComputedStyle(e).borderRadius')=='5px'
    if engine=='chromium':phone.screenshot(path='/tmp/mindex-remote-unified-'+theme+'.png',full_page=True)
   phone.emulate_media(color_scheme='light')
   phone.locator('#outputList button').click();phone.fill('#code',code.lower());phone.click('#connect')
   history=[]
   def pump(seconds=.3,drop=False):
    until=time.monotonic()+seconds
    while time.monotonic()<until:
     for source,target in ((host,phone),(phone,host)):
      packets=source.evaluate('remoteOut.splice(0)')
      for packet in packets:
       assert set(packet['payload'])=={'mode','box'}
       history.append((source,packet))
       if not drop:target.evaluate('p=>deliver(p)',packet)
     phone.wait_for_timeout(20)
   def ready(action):
    for _ in range(35):
     pump(.1)
     if phone.locator(f'[data-action="{action}"]').is_enabled():return
    raise AssertionError('not ready: '+action+' '+phone.locator('#status').inner_text())
   ready('next')
   assert host.locator('[data-remote-link]').is_visible()
   assert '예배 화면에서 유지' in host.locator('[data-remote-help]').inner_text()
   if engine=='chromium':host.screenshot(path='/tmp/mindex-remote-panel-compact.png')
   assert phone.frame_locator('#current iframe').locator('body').inner_text().startswith('첫 번째')
   for width in (320,390,768):
    phone.set_viewport_size({'width':width,'height':844});pump(.1)
    assert phone.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'overflow {width}'
    assert phone.locator('[data-action=next]').bounding_box()['height']>=70
    current=phone.locator('#current').bounding_box();prev=phone.locator('[data-action=prev]').bounding_box();nxt=phone.locator('[data-action=next]').bounding_box()
    middle=phone.locator('#phonePosition').bounding_box() if width<600 else current
    assert prev['x']+prev['width']<=middle['x'] and middle['x']+middle['width']<=nxt['x']
    if width<600:
     assert prev['y']==nxt['y'] and 835<=prev['y']+prev['height']<=844
    else:assert prev['width']==nxt['width']==50
    for button in phone.locator('[data-action]:visible').all():
     assert button.evaluate('e=>e.scrollWidth<=e.clientWidth')
     if button.get_attribute('data-action') == 'sermon-title':
      assert button.inner_text() == '설교 제목으로'
      assert button.locator('svg').count() == 0
      continue
     assert button.locator('svg').count()==1
     icon=button.locator('svg')
     expected=20 if button.get_attribute('data-action') in ('prev','next') else 16
     assert icon.bounding_box()['width']==expected
     assert icon.evaluate('e=>getComputedStyle(e).strokeWidth')=='1.5px'
    assert phone.locator('[data-action=play]').bounding_box()['height']==50
   phone.set_viewport_size({'width':390,'height':844})
   if engine=='chromium':phone.screenshot(path='/tmp/mindex-remote-phone.png',full_page=True)
   assert not phone.locator('#nextPreview').evaluate('e=>e.open')
   phone.locator('#nextPreview summary').click();assert phone.locator('#next').is_visible()
   phone.locator('#nextPreview summary').click();assert phone.locator('#next').is_hidden()
   # Browsing is read-only; selecting a fresh target uses the encrypted command gate.
   host.evaluate("state.presenter.slides.push(...Array.from({length:10},(_,i)=>({title:'추가 '+i,body:'미리보기',sectionLabel:'광고'})))");pump(1.2)
   before=host.evaluate('remoteCalls.length');phone.click('#slidesOpen');pump(1)
   assert phone.locator('#slidesList.groups button').count()==4
   assert '찬양 1 · 첫 곡 이름' in phone.locator('#slidesList button').first.inner_text()
   phone.locator('#slidesList button').first.click();pump(.5)
   assert phone.locator('#slidesList button').count()==1
   assert host.evaluate('remoteCalls.length')==before
   phone.click('#slideGroups');pump(.5)
   assert phone.locator('dialog:visible').count()==0
   assert phone.locator('#slidesOpen').get_attribute('aria-expanded')=='true'
   phone.fill('#slidesQuery','첫 곡 이름');phone.locator('#slidesSearch button').click();pump(.5)
   assert phone.locator('#slidesList button').count()==1
   phone.fill('#slidesQuery','');phone.locator('#slidesSearch button').click();pump(.5)
   assert host.evaluate('remoteCalls.length')==before
   assert phone.locator('#slidesList button[aria-current=true]').get_attribute('data-index')=='0'
   for width in (320,390,768):
    phone.set_viewport_size({'width':width,'height':844})
    assert phone.locator('#slidesPanel').evaluate('e=>e.scrollWidth<=e.clientWidth')
   phone.set_viewport_size({'width':390,'height':844})
   phone.screenshot(path='/tmp/mindex-remote-slides-'+engine+'.png',full_page=True)
   phone.locator('#slidesList button').last.click();pump(.5)
   assert phone.locator('#slidesList button').count()==10
   assert phone.locator('#slidesList button').first.get_attribute('data-index')=='3'
   assert phone.locator('#slidesNext, #slidesPrev').count()==0
   phone.locator('#slidesList button').last.scroll_into_view_if_needed()
   assert phone.locator('#slidesList button').last.get_attribute('data-index')=='12'
   assert host.evaluate('remoteCalls.length')==before
   phone.fill('#slidesQuery','마지막');phone.locator('#slidesSearch button').click();pump(.5)
   assert phone.locator('#slidesList button').count()==1
   phone.locator('#slidesList button').click();pump(.5)
   assert host.evaluate('state.presenter.index')==2
   assert phone.locator('#slidesPanel').is_visible()
   phone.click('#slidesClose')
   assert phone.locator('#slidesOpen').evaluate('e=>document.activeElement===e')
   ready('prev');phone.click('#slidesOpen');pump(.5)
   # Structural edit invalidates the old catalog even when a new command ticket arrives.
   host.evaluate("state.presenter.sourceSignature='changed-slides'");pump(1.2)
   assert phone.locator('#slidesList button').first.is_disabled()
   phone.locator('#slidesSearch button').click();pump(.5)
   assert phone.locator('#slidesList button').first.is_enabled()
   phone.locator('#slidesList button').first.click();pump(.5)
   assert host.evaluate('state.presenter.index')==2
   phone.locator('#slidesList button').first.click();pump(.5)
   assert host.evaluate('state.presenter.index')==0
   host.evaluate('state.presenter.slides.splice(3)');pump(1.2)
   ready('next');phone.click('[data-action=next]');pump();assert host.evaluate('state.presenter.index')==1
   assert phone.locator('#result').inner_text()=='처리 완료'
   # Encrypted replay must not execute twice.
   command_packet=[packet for source,packet in history if source==phone and packet['payload']['mode']=='session'][-1]
   count=host.evaluate('remoteCalls.length');host.evaluate('p=>deliver(p)',command_packet);pump();assert host.evaluate('remoteCalls.length')==count
   for action in ('prev','transparent','untransparent','blank','unblank','play','resume','pause','play','stop'):
    ready(action);phone.click(f'[data-action="{action}"]');pump();assert phone.locator('#result').inner_text()=='처리 완료',action
   assert phone.locator('#blank svg.lucide-eye-off').count()==1
   assert not host.evaluate('state.serviceMusic.playing')
   assert phone.locator('[data-action=output-fullscreen]').is_disabled()
   assert phone.locator('#outputPin').is_disabled()
   assert phone.locator('#outputStop').is_hidden()
   host.evaluate("window.mindexElectron={fullscreenPresenterOutput:async()=>{remoteCalls.push('fullscreen')},setPresenterAlwaysOnTop:async({enabled})=>{remoteCalls.push(enabled?'pin':'unpin')}};void 0")
   for action,expected in (('output-fullscreen','fullscreen'),('output-pin','pin'),('output-unpin','unpin')):
    ready(action);phone.click(f'[data-action="{action}"]');pump()
    assert host.evaluate('remoteCalls.at(-1)')==expected
   host.evaluate('delete window.mindexElectron')
   # A local change between displayed state and command rejects the stale request.
   ready('next');host.evaluate('state.presenter.index=2');phone.click('[data-action=next]');pump()
   assert '바뀌었습니다' in phone.locator('#result').inner_text()
   phone.click("#slidesClose")
   # Encrypted video transport and phone touch targets; actual media is tested separately.
   host.evaluate("window.remoteVideo={status:'paused',ready:true,revision:0,identity:'fixture'};presenterRemoteVideoState=()=>remoteVideo;requestPresenterVideoCommand=async(sid,action)=>{remoteCalls.push('video-'+action);remoteVideo.status=action==='pause'?'paused':'playing';remoteVideo.revision++;};void 0")
   for action in ('video-play','video-pause','video-restart'):
    ready(action);phone.click(f'[data-action="{action}"]');pump();assert phone.locator('#result').inner_text()=='처리 완료',action
    assert host.evaluate('remoteCalls.at(-1)')==action
   for width in (320,390,768):
    phone.set_viewport_size({'width':width,'height':844});pump(.1)
    assert phone.evaluate('document.documentElement.scrollWidth<=innerWidth')
    for button in phone.locator('#videoControls button').all():
     assert button.bounding_box()['height']==50
     assert button.evaluate('e=>e.scrollWidth<=e.clientWidth')
     assert button.locator('svg').bounding_box()['width']==16
   assert phone.locator('#audioControls').bounding_box()['y']<phone.locator('#videoControls').bounding_box()['y']
   host.evaluate('remoteVideo=null');pump(1.2);assert phone.locator('#videoControls').is_hidden()
   assert phone.locator('#videoStatus').inner_text()=='연결된 영상 없음'
   assert all(button.is_disabled() for button in phone.locator('#videoControls button').all())
   # Real PC media hooks fan out promptly without increasing the heartbeat rate.
   host.evaluate('state.serviceMusic.pending=true;updateServiceMusicTransportControls()');pump(.4)
   assert phone.locator('#music').inner_text()=='음원 준비 중'
   host.evaluate('state.serviceMusic.pending=false;updateServiceMusicTransportControls()');pump(.4)
   assert phone.locator('#music').inner_text()!='음원 준비 중'
   # No audio/media objects on the remote page.
   assert phone.locator('audio,video').count()==0
   assert phone.locator('.slide-preview iframe').count()==2
   for frame in phone.locator('.slide-preview iframe').all():assert frame.get_attribute('sandbox')==''
   # Disconnects disable immediately once freshness expires. No commands queued.
   pump(4.2,drop=True);assert phone.locator('[data-action=next]').is_disabled()
   assert '잠김' in phone.locator('#status').inner_text()
   pump(1.5);ready('prev')
   # Browsing another service keeps this output's controller; ending the output revokes it.
   host.evaluate("state.selectedServiceId='other-service'");pump(1.5);ready('prev')
   host.evaluate("isPresenterOutputWindowOpen=()=>false;presenterControllerIsLive=()=>false");pump(2.2)
   assert host.locator('[data-remote-code]').inner_text()==''
   pump(3.2);assert phone.locator('[data-action=next]').is_disabled()
   # Explicit output end returns to pairing automatically, without a manual disconnect.
   assert phone.locator('#disconnect').is_hidden()
   assert phone.locator('#pairForm').is_hidden()
   phone.locator('#outputList button').click()
   phone.fill('#code','9999');phone.click('#connect');pump();assert '확인' in phone.locator('#status').inner_text()
   print('PASS',engine,'separate contexts: phone/tablet layout, pairing, actions, replay, stale revision, outage, service switch, invalid code')
   host_context.close();phone_context.close();browser.close()
finally:server.shutdown()
