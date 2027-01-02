"""Service-date seasonal defaults, explicit-media preservation, and local MP4 decode."""
import os
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'
from urllib.parse import urlsplit
from pathlib import Path
import smoke_app
from smoke_app import launch_chromium, start_local_app_server, sync_playwright
smoke_app.extract_supa_config = lambda: ('', '')
server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ('chromium', 'webkit'):
            browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
            page = browser.new_page()
            page.route('**/*', lambda r: r.continue_() if r.request.method in ('GET','HEAD') and urlsplit(r.request.url).netloc == urlsplit(url).netloc else r.abort())
            page.goto(url+'?mindexSmokeRaw=1')
            page.wait_for_function("typeof presenterDefaultWaitingVideoSource==='function'&&!document.body.classList.contains('ui-booting')")
            print(engine, page.evaluate('''() => {
              const check=(v,m)=>{if(!v)throw Error(m)};
              const cases=[['2025-12-25',false],['2026-11-28',false],['2026-11-29',true],['2026-12-25',true],['2026-12-31',true],['2027-01-05',true],['2027-01-06',false],['2027-11-27',false],['2027-11-28',true],['2028-01-05',true],['2028-01-06',false],['2028-11-27',false],['2028-12-03',true],['',false],['invalid',false],['2027-02-30',false]];
              for(const [date,seasonal] of cases){
                const svc={id:'season-fixture',type_id:'sunday-main',date};
                const expected=presenterDefaultWaitingVideoSource(svc);
                check(expected.includes('christmas-ready-loop-')===seasonal,'boundary '+date);
                check(presenterReadySlide(svc).videoSrc===expected,'generated default '+date);
                const item={id:'ready-item',label:'대기 영상',_worshipSectionKey:'ready',memo:JSON.stringify({presenterRole:'waiting_loop'})};
                const original=JSON.stringify(item);
                check(presenterPreparationSlide(svc,item,0).videoSrc.endsWith(expected),'element default '+date);
                check(JSON.stringify(item)===original,'source mutation');
              }
              const svc={id:'season-fixture',type_id:'sunday-main',date:'2026-12-25'};
              const item={id:'custom',label:'대기 영상',memo:JSON.stringify({presenterRole:'waiting_loop',asset:{kind:'video',url:'https://example.test/custom.mp4',name:'custom'},playback:{muted:false,loop:false}})};
              const original=JSON.stringify(item);
              const videos={default:'https://example.test/base.mp4',spring:'https://example.test/spring.mp4',S5:'https://example.test/easter.mp4','2027-03-28':'https://example.test/date.mp4'};
              state.annualPlans={2027:{waitingVideos:videos}};
              const at=date=>({...svc,date});
              for(const [date,name] of [['2027-03-28','date'],['2027-03-31','easter'],['2027-04-04','spring'],['2027-07-15','base']]){
                const slide=presenterReadySlide(at(date));
                check(slide.videoSrc.endsWith('/'+name+'.mp4'),date+' '+slide.videoSrc);
                const host=document.createElement('div');
                host.innerHTML=renderPresenterVideoSlide(slide);
                const video=host.querySelector('video');
                document.body.append(video);
                video.dispatchEvent(new Event('error'));
                check(video.src.includes('chromakey-ready-loop')&&!video.dataset.waitingFallback,'fallback');
                video.remove();
              }
              Object.defineProperty(navigator,'onLine',{configurable:true,value:false});
              check(presenterReadySlide(at('2027-03-28')).videoSrc.includes('chromakey-ready-loop'),'offline');
              delete navigator.onLine;
              const direct=presenterPreparationSlide(at('2027-03-28'),item,0);
              check(!direct.waitingFallback&&direct.videoSrc.endsWith('/custom.mp4'),'override');
              check(presenterPreparationSlide(svc,item,0).videoSrc==='https://example.test/custom.mp4','explicit asset replaced');
              check(JSON.stringify(item)===original,'explicit settings mutated');
              check(!presenterReadySlide({...svc,type_id:'children'}).videoSrc,'clean ready changed');
              const host=document.createElement('div');
              host.innerHTML=renderPresenterVideoSlide(presenterReadySlide(svc),{noChromakey:true});
              const v=host.querySelector('video');
              check(v.hasAttribute('muted')&&v.hasAttribute('loop'),'waiting playback defaults lost');
              const preview=document.createElement('div');preview.innerHTML=renderPresenterVideoSlide(presenterReadySlide(svc),{previewStage:true});
              check(preview.querySelector('video').getAttribute('src').split('#')[0]===v.getAttribute('src'),'preview/output source mismatch');
              v.id='season-video-fixture';v.style.cssText='position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;background:black;z-index:2147483647';document.body.append(v);
              return 'PASS boundaries, generated/element parity, explicit assets/settings, clean ready and no writes';
            }'''), flush=True)
            page.wait_for_function("document.getElementById('season-video-fixture').readyState>=2", timeout=45000)
            assert page.evaluate("(()=>{const v=document.getElementById('season-video-fixture');return v.videoWidth===1920&&v.videoHeight===1080&&v.duration>240&&v.duration<242})()")
            page.evaluate("document.getElementById('season-video-fixture').pause()")
            for seconds in (30,120,235):
                page.evaluate('(s)=>{document.getElementById("season-video-fixture").currentTime=s}',seconds)
                page.wait_for_function('(s)=>{const v=document.getElementById("season-video-fixture");return !v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-s)<.2}',arg=seconds)
            evidence = Path(__file__).resolve().parents[1] / 'output' / 'calendar-2027-xmas'
            evidence.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(evidence / (engine+'-waiting.png')))
            print('PASS',engine,'original MP4 1080p metadata and decoded seeks 30/120/235s',flush=True)
            browser.close()
finally:
    server.shutdown()
