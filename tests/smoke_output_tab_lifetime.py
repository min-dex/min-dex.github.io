"""Real same-profile tabs: no passive sender takeover; last main closes output."""
import os
import faulthandler
import time
from urllib.parse import urlsplit
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import start_local_app_server,sync_playwright,launch_chromium,prepare_server_state_fixture
def stage(engine, name, action):
 started=time.monotonic()
 print(f'{engine} START {name}',flush=True)
 # Diagnostics only: never settle a pending operation or relax its assertion.
 # The existing cloud/check.py 180-second process deadline remains authoritative.
 faulthandler.dump_traceback_later(45,repeat=True)
 try:
  result=action()
 except BaseException:
  print(f'{engine} FAIL {name} after {time.monotonic()-started:.2f}s',flush=True)
  raise
 else:
  print(f'{engine} END {name} after {time.monotonic()-started:.2f}s',flush=True)
  return result
 finally:
  faulthandler.cancel_dump_traceback_later()

s,u=stage('server','start',start_local_app_server)
fixture=r'''(mode)=>{
 const prepare=mode===true, refreshed=mode==='updated';
 window.svc={id:'tab-lifetime-fixture',type_id:'sunday-second',title:'탭 검증'};
 state.services=[svc];state.serviceItems={[svc.id]:[]};state.selectedServiceId=svc.id;
 canUseClientData=()=>false;songCatalogLoaded=true;
 state.client={from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id:svc.id,save_revision:1},error:null})})})})};
 hydratePresenterServiceData=async()=>{};
 window.fixtureSlides=[presenterReadySlide(svc),{id:'one',elementId:'song',type:'lyrics',layout:'lower_bar_text',title:'곡',text:'ONE',outputContext:'clean',backgroundVideo:'tests/fixtures/praise-background.webm'},{id:'two',elementId:'song',type:'lyrics',layout:'lower_bar_text',title:'곡',text:refreshed?'UPDATED ACTIVE':'TWO',outputContext:'clean',backgroundVideo:'tests/fixtures/praise-background.webm'},{id:'future',elementId:'future',type:'lyrics',text:refreshed?'UPDATED NEXT':'NEXT'}];
 buildServicePresenterSlides=()=>fixtureSlides;presenterSlideBuildSourceSignature=()=> 'lifetime-fixture';
 hydratePresenterOutputInBackground=()=>{};renderPresenterControlState=()=>{};
 if(prepare){preparePresenterService(svc.id);selectPresenterBoardSlide(svc.id,1,{render:false});}
 document.body.innerHTML='<button id="open">시작</button>';
 document.getElementById('open').onclick=()=>runPresenterAction('open',svc.id);
}'''
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   b=stage(engine,'launch',lambda: launch_chromium(p) if engine=='chromium' else p.webkit.launch())
   ctx=stage(engine,'new_context',lambda: b.new_context(service_workers='block'))
   ctx.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(u).netloc else r.abort())
   main=stage(engine,'new_page',ctx.new_page);stage(engine,'main.goto',lambda: main.goto(u));main.wait_for_function("!!window.MindexPresenterLifetime&&!!window.MindexPresenterFreshness&&!document.body.classList.contains('ui-booting')")
   assert main.evaluate('!!navigator.locks?.query')
   prepare_server_state_fixture(main);main.evaluate(fixture,True)
   with main.expect_popup() as popup:main.click('#open')
   output=popup.value;output.wait_for_function("document.body.textContent.includes('ONE')")
   session=main.evaluate('state.presenter.outputSessionId')
   second=ctx.new_page();second.goto(u);second.wait_for_function("!!window.MindexPresenterLifetime&&!document.body.classList.contains('ui-booting')")
   prepare_server_state_fixture(second);second.evaluate(fixture,False)
   assert second.evaluate("!state.presenter.serviceId&&!MindexPresenterLifetime.owns(readPresenterStoredPayload()?.outputSessionId)")
   second.evaluate("()=>{const p=readPresenterStoredPayload();publishPresenterPayload({...p,index:0,slides:[{type:'lyrics',text:'STALE'}]},{force:true});restorePresenterControllerSession()}")
   output.wait_for_timeout(1200);assert output.evaluate("document.body.textContent.includes('ONE')&&!document.body.textContent.includes('STALE')")
   # Duplicating a main tab copies sessionStorage, but must not acquire its held owner lock.
   with main.expect_popup() as duplicate:main.evaluate('(u)=>window.open(u,"_blank")',u)
   copied=duplicate.value;copied.wait_for_function("!!window.MindexPresenterLifetime&&!document.body.classList.contains('ui-booting')")
   prepare_server_state_fixture(copied);copied.evaluate(fixture,False);assert copied.evaluate('(id)=>!MindexPresenterLifetime.owns(id)',session)
   for i in [2,1,2]:
    main.evaluate('(i)=>runPresenterAction(i===2?"next":"prev",svc.id)',i)
    output.wait_for_function('(t)=>document.body.textContent.includes(t)',arg='TWO' if i==2 else 'ONE')
    second.reload();second.wait_for_function("!!window.MindexPresenterLifetime&&!document.body.classList.contains('ui-booting')")
    prepare_server_state_fixture(second);second.evaluate(fixture,False);assert second.evaluate('!state.presenter.serviceId')
    assert main.evaluate('(i)=>state.presenter.index===i',i)
   output.wait_for_function("()=>{const v=document.querySelector('#presenterOutputRoot > video.presenter-output-background-video');return v?.readyState>=2&&!v.paused&&v.style.opacity==='1'}")
   output.evaluate("window.beforeControllerReload=document.querySelector('#presenterOutputRoot > video.presenter-output-background-video')")
   main.reload();main.wait_for_function("!!window.MindexPresenterLifetime&&!document.body.classList.contains('ui-booting')")
   prepare_server_state_fixture(main)
   # The receiver may have moved after startup captured its restore snapshot.
   main.evaluate("()=>{const latest=readPresenterStoredPayload();if(latest.index!==2)throw Error('latest frame fixture missing');state.presenter.restorePayload={...latest,index:1,slideAnchor:presenterSlideAnchor(latest.slides[1]),updatedAt:latest.updatedAt-1}}")
   main.evaluate(fixture,'updated')
   main.wait_for_function('(id)=>MindexPresenterLifetime.owns(id)&&state.presenter.serviceId===svc.id',arg=session)
   assert main.evaluate('state.presenter.index===2'), 'controller reload republished the older frame'
   assert output.evaluate("document.body.textContent.includes('TWO')")
   assert main.evaluate("readPresenterStoredPayload().slides.some(s=>s.text==='UPDATED NEXT') && readPresenterStoredPayload().slides[2].text==='TWO'")
   assert output.evaluate("beforeControllerReload===document.querySelector('#presenterOutputRoot > video.presenter-output-background-video')&&!beforeControllerReload.paused")
   # canplay may resume this short looping fixture after seek; hold its selected
   # frame until reload so pagehide tests a decoded frame, not a loop-boundary seek.
   # The listener belongs to the old document; restored playback is still required.
   stage(engine,'seek selected background frame',lambda: output.evaluate("async()=>{const v=beforeControllerReload;v.addEventListener('play',()=>v.pause());v.pause();const seek=new Promise(r=>v.addEventListener('seeked',r,{once:true}));v.currentTime=v.duration*.5;await seek}"))
   output.wait_for_function("beforeControllerReload.paused&&!beforeControllerReload.seeking&&beforeControllerReload.readyState>=2&&beforeControllerReload.currentTime>0.02")
   output.add_init_script("window.savedReloadTime=JSON.parse(sessionStorage.getItem('mindex.presenter.background-checkpoint')||'null')?.time; document.addEventListener('loadeddata',e=>{if(e.target.matches('video.presenter-output-background-video'))window.decodedBackground=e.target},true); document.addEventListener('seeked',e=>{if(e.target.matches('video.presenter-output-background-video')){window.restoredAfterDecode??=window.decodedBackground===e.target;window.restoredSeekTime??=e.target.currentTime}},true)")
   output.evaluate("""()=>window.addEventListener('pagehide',()=>{
    const v=document.querySelector('#presenterOutputRoot > video.presenter-output-background-video');
    const c=JSON.parse(sessionStorage.getItem('mindex.presenter.background-checkpoint')||'null');
    sessionStorage.setItem('fixture-reload-diagnostic',JSON.stringify({ready:v?.readyState,width:v?.videoWidth,seeking:v?.seeking,opacity:v?.style.opacity,time:v?.currentTime,savedTime:c?.time,posterBytes:c?.poster?.length||0}));
   })""")
   held=[]
   output.route('**/tests/fixtures/praise-background.webm',lambda route:held.append(route))
   stage(engine,'output.reload',lambda: output.reload(wait_until='domcontentloaded'))
   try:
    output.wait_for_selector('.presenter-background-reload-poster',state='visible',timeout=8000)
   except Exception:
    print(engine,'POSTER DIAGNOSTIC',output.evaluate("""()=>({ready:document.readyState,bootFailed:document.body.dataset.bootFailed,runtime:typeof renderPresenterOutput,root:!!document.getElementById('presenterOutputRoot'),poster:!!document.querySelector('.presenter-background-reload-poster'),savedTime:window.savedReloadTime,checkpoint:JSON.parse(sessionStorage.getItem('fixture-reload-diagnostic')||'null'),video:[...document.querySelectorAll('video.presenter-output-background-video')].map(v=>({ready:v.readyState,seeking:v.seeking,paused:v.paused,error:v.error?.code,time:v.currentTime}))})"""),'held',len(held),flush=True)
    raise
   output.wait_for_function("document.querySelector('.presenter-background-reload-poster')?.naturalWidth>0")
   assert output.evaluate("()=>{const layer=document.querySelector('.presenter-output-layer.is-active');const text=layer.querySelector('.presenter-slide-text');return text?.textContent.includes('TWO')&&text.getBoundingClientRect().width>0&&getComputedStyle(layer).opacity==='1'}"), 'lyrics hidden while restoring background'
   output.wait_for_function("Number.isFinite(savedReloadTime) && savedReloadTime>0.02")
   assert held
   for route in held:route.continue_()
   output.unroute('**/tests/fixtures/praise-background.webm')
   try:
    output.wait_for_function("Number.isFinite(window.restoredSeekTime) && Math.abs(restoredSeekTime-savedReloadTime)<.08",timeout=10000)
   except Exception:
    print(engine,'RELOAD DIAGNOSTIC',output.evaluate("()=>{const v=document.querySelector('#presenterOutputRoot > video.presenter-output-background-video');return {saved:window.savedReloadTime,restored:window.restoredSeekTime,time:v?.currentTime,duration:v?.duration,ready:v?.readyState,seeking:v?.seeking,error:v?.error?.code,paused:v?.paused}}"),flush=True)
    raise
   assert output.evaluate('window.restoredAfterDecode'), 'background seek preceded first decoded frame'
   output.wait_for_selector('.presenter-background-reload-poster',state='detached',timeout=5000)
   assert output.evaluate("()=>{const v=document.querySelector('#presenterOutputRoot > video.presenter-output-background-video');return v?.readyState>=2&&!v.paused}")
   print(engine,'PASS reload preserves live element, refreshes upcoming content, restores still, lyrics and playhead',flush=True)
   # A pre-upgrade controller has no resume token. Only its original output Window can attest it.
   main.evaluate("()=>{for(const key of Object.keys(sessionStorage))if(key.startsWith('mindex.presenter.lifetime:'))sessionStorage.removeItem(key)}")
   main.reload();main.wait_for_function("!!window.MindexPresenterLifetime&&!document.body.classList.contains('ui-booting')")
   prepare_server_state_fixture(main);main.evaluate(fixture,False)
   main.wait_for_function('(id)=>MindexPresenterLifetime.owns(id)&&state.presenter.serviceId===svc.id&&state.presenter.index===2',arg=session)
   assert second.evaluate('(id)=>!MindexPresenterLifetime.owns(id)',session)
   print(engine,'PASS new/duplicate/reloaded passive tabs do not publish; owner reload and pre-upgrade original-opener migration recover frame',flush=True)
   # The original opener can close while another main stays open, even with no heartbeat responses.
   await_fullscreen='async()=>{await presenterOutputFullscreenTask?.catch(()=>{});if(document.fullscreenElement)await document.exitFullscreen()}'
   stage(engine,'settle fullscreen',lambda: output.evaluate(await_fullscreen));stage(engine,'main.close',main.close);stage(engine,'second.close',second.close)
   copied.evaluate('window.dispatchEvent(new Event("blur"))')
   output.wait_for_timeout(9000);assert not output.is_closed();assert output.evaluate("document.body.textContent.includes('TWO')")
   stage(engine,'copied.close',copied.close)
   try:output.wait_for_event('close',timeout=16000)
   except Exception:
    print(engine,'LIFETIME DIAGNOSTIC',output.evaluate('async()=>({opener:!!window.opener,closed:window.opener?.closed,url:location.href,locks:await navigator.locks.query()})'),flush=True)
    raise
   print(engine,'PASS other main lock keeps frame with opener closed; last main closure closes actual popup',flush=True)
   stage(engine,'context.close',ctx.close);stage(engine,'browser.close',b.close)
except Exception as error:
 import traceback
 line=next((frame.lineno for frame in reversed(traceback.extract_tb(error.__traceback__)) if frame.filename==__file__),0)
 print(f"::error::smoke_output_tab_lifetime {engine} line {line} {type(error).__name__}",flush=True)
 raise
finally:
 stage('server','shutdown',s.shutdown);stage('server','close',s.server_close)
