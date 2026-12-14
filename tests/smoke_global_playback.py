"""Global transport uses the active owner across views; no real audio or DB writes."""
import os
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from urllib.parse import urlsplit
from smoke_app import prepare_server_state_fixture, launch_chromium, start_local_app_server, sync_playwright

def main():
    server,url=start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium','webkit'):
                browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
                try:
                    page=browser.new_page(viewport={'width':1440,'height':900})
                    page.add_init_script("""window.open=()=>null;
                      Element.prototype.requestFullscreen=()=>Promise.resolve();
                      Element.prototype.webkitRequestFullscreen=()=>{};""")
                    page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc and r.request.method in ('GET','HEAD') else r.abort())
                    page.goto(url)
                    page.wait_for_function("typeof renderGlobalPlaybackControls==='function' && !document.body.classList.contains('ui-booting')")
                    prepare_server_state_fixture(page)
                    print(engine,page.evaluate('''async()=>{
                      const check=(v,m)=>{if(!v)throw Error(m)};
                      check(state.serviceMusic.fadeStopEnabled,'new profile must default to fade stop');
                      state.serviceMusic.fadeStopEnabled=false; // Immediate-stop transport cases; fade envelope has its own unit coverage.
                      const host=document.getElementById('globalPlaybackControls');
                      renderGlobalPlaybackControls();check(host.hidden,'idle transport shown');
                      state.module='presenter';renderGlobalPlaybackControls();check(!host.hidden&&host.textContent.includes('선택된 음악이 없습니다.'),'idle music menu unavailable');
                      state.module='service';state.selectedServiceId='other';
                      state.services=[{id:'owner',type_id:'friday',title:'금요기도회 자율기도'},{id:'other',title:'다른 예배'}];
                      const audio={paused:true,currentTime:0,src:'',pause(){this.paused=true},play(){this.paused=false;return Promise.resolve()},removeAttribute(){this.src=''}};
                      state.serviceMusic.audio=audio;
                      const binding={serviceMusicSource:SERVICE_SLOT_MUSIC['prayer.meeting.free'].source,serviceMusicServiceId:'owner',serviceMusicLabel:'자율기도 음악',serviceMusicRepeatAllowed:'false'};
                      await runServiceMusicAction('toggle',binding);
                      check(!host.hidden&&host.textContent.includes('음악 재생 중'),'playing missing');
                      const inputRow=document.createElement('aside');inputRow.innerHTML=renderPresenterInputAudioControls(binding.serviceMusicSource,'입력 음원','owner','fixture-element',true);document.body.append(inputRow);
                      audio.currentTime=8;inputRow.querySelector('button').click();await new Promise(r=>setTimeout(r,0));
                      check(audio.paused&&audio.currentTime===8&&state.serviceMusic.mode==='manual','input pause switched manual audio to timing restart');
                      inputRow.querySelector('button').click();await new Promise(r=>setTimeout(r,0));
                      check(!audio.paused&&audio.currentTime===8&&state.serviceMusic.mode==='manual','input resume reset manual audio');inputRow.remove();
                      const click=async action=>{host.querySelector(`[data-global-playback-action="${action}"]`).click();await new Promise(r=>setTimeout(r,0))};
                      audio.currentTime=42;
                      for(const module of ['praise','scripture','home']){state.module=module;renderModuleSwitcher();check(!host.hidden&&!audio.paused&&audio.currentTime===42,'navigation altered playback');}
                      await click('toggle');check(audio.paused&&audio.currentTime===42&&host.textContent.includes('일시정지'),'global pause');
                      await click('toggle');check(!audio.paused&&state.serviceMusic.ownerServiceId==='owner'&&audio.currentTime===42,'global resume changed owner');
                      state.presenter.serviceId='owner';state.presenter.outputWindow={closed:false,close(){this.closed=true}};
                      const inline=document.createElement('aside');inline.id='volume-fixture';inline.innerHTML=renderServiceMusicPlayer({source:binding.serviceMusicSource,serviceId:'owner'});document.body.append(inline);
                      updateServiceMusicTransportControls();
                      const volume=host.querySelector('[data-service-music-volume]');
                      check(!volume.disabled&&volume.step==='0.25','live volume unavailable or wrong step');
                      const labels=[host,inline].map(node=>node.querySelector('[data-service-music-volume-value]'));
                      const volumeChanges=new MutationObserver(()=>{});
                      for(const label of labels)volumeChanges.observe(label.closest('.svc-volume-control'),{subtree:true,childList:true,attributes:true,characterData:true});
                      for(let i=0;i<5;i++)updateServiceMusicTransportControls();
                      check(!volumeChanges.takeRecords().length,'unchanged volume rewrote the controls during navigation');
                      volumeChanges.disconnect();
                      volume.value='3.25';volume.dispatchEvent(new Event('input',{bubbles:true}));
                      check(audio.volume===0.65&&inline.querySelector('input').value==='3.25','global volume not shared');
                      check([host,inline].every(node=>node.querySelector('[data-service-music-volume-value]').textContent==='65%'&&node.querySelector('[data-service-music-volume]').getAttribute('aria-valuetext')==='65%'),'volume labels out of sync');
                      setServiceMusicVolume(3.13);check(audio.volume===0.65,'setter did not quantize to 5%');
                      state.presenter.outputWindow.closed=true;renderGlobalPlaybackControls();
                      check(host.querySelector('[data-service-music-volume]').disabled&&inline.querySelector('input').disabled,'off-air slider enabled');
                      setServiceMusicVolume(5);check(audio.volume===0.65,'off-air stale event changed volume');
                      state.presenter.outputWindow.closed=false;renderGlobalPlaybackControls();
                      check(!host.querySelector('[data-service-music-volume]').disabled,'restart did not unlock slider');
                      inline.remove();
                      renderGlobalPlaybackControls();
                      check(!document.getElementById('returnLiveServiceBtn')&&!host.querySelector('[data-global-playback-action="output-stop"]'),
                        'retired output controls leaked into the shell or media panel');
                      await runPresenterAction('stop','owner');check(!isPresenterOutputWindowOpen()&&!audio.paused,'output stop affected music');
                      await click('stop');check(audio.paused&&audio.currentTime===0&&host.textContent.includes('음악 정지'),'global stop');
                      await click('toggle');check(!audio.paused,'restart missing');
                      let finish;audio.play=()=>new Promise(r=>finish=r);runServiceMusicAction('stop',binding);
                      const pending=runServiceMusicAction('toggle',binding);check(host.textContent.includes('음악 준비 중'),'pending missing');
                      await click('toggle');finish();await pending;check(!state.serviceMusic.playing&&!state.serviceMusic.pending,'cancel revived playback');
                      audio.play=function(){this.paused=false;return Promise.resolve()};await runServiceMusicAction('toggle',binding);
                      state.presenter.outputWindow={closed:false,close(){this.closed=true}};renderGlobalPlaybackControls();
                      clearServiceMusicSyncTimer();return 'PASS navigation, owner controls, pause/resume/stop, pending cancellation and independent output stop';
                    }'''),flush=True)
                    page.evaluate('state.serviceMusic.fadeStopEnabled=true;renderGlobalPlaybackControls()')
                    launcher=page.locator('[popovertarget="globalPlaybackPanel"]').first
                    assert launcher.inner_text()==''
                    assert launcher.get_attribute('aria-label')=='미디어 관리'
                    assert launcher.get_attribute('title')=='미디어 관리'
                    assert launcher.evaluate("""button=>{
                      const peer=document.getElementById('themeBtn');
                      const a=getComputedStyle(button), b=getComputedStyle(peer);
                      return ['width','height','paddingTop','paddingRight','paddingBottom','paddingLeft','flexBasis','borderRadius'].every(key=>a[key]===b[key])
                        && getComputedStyle(button,'::before').width===getComputedStyle(peer,'::before').width;
                    }""")
                    assert launcher.locator('svg.lucide').count()==1
                    launcher.click()
                    panel=page.locator('#globalPlaybackPanel')
                    assert panel.is_visible()
                    volume=panel.get_by_role('slider',name='음악 볼륨')
                    volume.focus();volume.press('Home');volume.press('ArrowRight')
                    assert volume.get_attribute('aria-valuetext')=='5%'
                    assert page.evaluate('state.serviceMusic.audio.volume===0.05')
                    assert volume.evaluate('e=>document.activeElement===e')
                    assert panel.locator('[data-global-playback-action="toggle"]').evaluate("e=>{const s=getComputedStyle(e);return s.height==='30px'&&s.paddingLeft==='10px'&&s.paddingRight==='10px'&&s.fontWeight==='600'}")
                    fade=panel.get_by_label('페이드아웃 정지', exact=True)
                    assert fade.is_checked()
                    fade.uncheck()
                    fade.check()
                    page.evaluate('()=>MINDEX_SERVER_STORAGE.flush()')
                    # flush can join an older batch; wait for queued follow-up writes as well.
                    page.wait_for_function('!MINDEX_SERVER_STORAGE.pending')
                    assert page.evaluate("state.serviceMusic.fadeStopEnabled && MINDEX_SERVER_STORAGE.getItem('local','mindex.music.fadeStop')==='true'")
                    page.evaluate('renderGlobalPlaybackControls()')
                    assert fade.is_checked()
                    fade.uncheck()
                    page.evaluate('()=>MINDEX_SERVER_STORAGE.flush()')
                    # flush can join an older batch; wait for queued follow-up writes as well.
                    page.wait_for_function('!MINDEX_SERVER_STORAGE.pending')
                    assert page.evaluate("!state.serviceMusic.fadeStopEnabled && MINDEX_SERVER_STORAGE.getItem('local','mindex.music.fadeStop')==='false'")
                    assert panel.locator('[data-presenter-action], [data-presenter-always-on-top], [data-global-playback-action="return"], [data-global-playback-action="output-stop"]').count()==0
                    assert page.evaluate("""()=>{const html=renderPresenterControlsTop(state.services[0],[],false,0);return html.includes('data-presenter-action="detect-screens"')&&html.includes('data-presenter-always-on-top')}""")
                    before=page.locator('#globalPlaybackControls').bounding_box()
                    page.evaluate('renderGlobalPlaybackControls()')
                    assert panel.is_visible()
                    panel.locator('[data-global-playback-action="toggle"]').click()
                    assert panel.is_visible(), 'playback refresh closed panel'
                    assert page.locator('#globalPlaybackControls').bounding_box()['width']==before['width']
                    for width in (1440,1000,800,390):
                        page.set_viewport_size({'width':width,'height':900})
                        assert page.evaluate('''()=>{const r=document.getElementById('globalPlaybackControls');return r.scrollWidth<=r.clientWidth+1}'''),f'overflow {width}'
                        assert page.locator('#monitorPanelBtn').inner_text()==''
                        assert page.locator('#monitorPanelBtn').get_attribute('aria-label')=='접속 현황'
                        assert page.locator('#monitorPanelBtn').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
                        # Before icon hydration and after SVG replacement, the utility
                        # control must keep the same topbar hit target and centered icon.
                        for hydrated in (False, True):
                            page.evaluate('''hydrated => {
                              const button=document.getElementById('monitorPanelBtn');
                              button.innerHTML='<i data-lucide="activity"></i>';
                              if(hydrated) {
                                refreshIcons(button);
                                if(button.firstElementChild.tagName.toLowerCase()!=='svg') throw Error('SVG not rendered');
                              }
                            }''', hydrated)
                            assert page.locator('#monitorPanelBtn').evaluate('''button => {
                              const b=button.getBoundingClientRect(), i=button.firstElementChild.getBoundingClientRect();
                              const size=parseFloat(getComputedStyle(button).getPropertyValue('--topbar-btn-size'));
                              return b.width===size && b.height===size && i.width===16 && i.height===16
                                && Math.abs(i.x+i.width/2-b.x-b.width/2)<1
                                && button.scrollWidth<=button.clientWidth+1;
                            }'''), (engine,width,hydrated)
                        box=panel.bounding_box()
                        assert box['x']>=0 and box['x']+box['width']<=width+1,box
                        page.screenshot(path=f'/tmp/mindex-global-panel-{engine}-{width}.png')
                    page.evaluate("applyTheme('dark')")
                    page.set_viewport_size({'width':1440,'height':900})
                    page.screenshot(path=f'/tmp/mindex-global-panel-{engine}-dark.png')
                    page.keyboard.press('Escape')
                    assert not panel.is_visible()
                    page.wait_for_function('document.activeElement===document.querySelector(".global-playback-trigger")')
                    page.set_viewport_size({'width':1440,'height':900})
                    page.screenshot(path='/tmp/mindex-global-playback-'+engine+'.png')
                    page.evaluate("""()=>{const host=document.createElement('aside');host.id='lower-output-fixture';host.className='svc-presenter-side-panel';host.style.cssText='position:fixed;bottom:0;left:0;width:280px;z-index:9999';host.innerHTML=renderPresenterControlsTop(state.services[0],[],false,0);document.body.append(host)}""")
                    lower=page.locator('#lower-output-fixture')
                    assert lower.locator('[data-presenter-action="detect-screens"]').is_visible()
                    assert lower.locator('[data-presenter-always-on-top]').count()==1
                    assert lower.evaluate('e=>e.scrollWidth<=e.clientWidth+2')
                    lower.screenshot(path=f'/tmp/mindex-lower-output-{engine}.png')
                    lower.evaluate('e=>e.remove()')
                    launcher.click()
                    fade.check()
                    page.evaluate('()=>MINDEX_SERVER_STORAGE.flush()')
                    # flush can join an older batch; wait for queued follow-up writes as well.
                    page.wait_for_function('!MINDEX_SERVER_STORAGE.pending')
                    page.reload()
                    page.wait_for_function("typeof state==='object' && !document.body.classList.contains('ui-booting')")
                    prepare_server_state_fixture(page)
                    assert page.evaluate('state.serviceMusic.fadeStopEnabled'), 'device preference lost on reload'
                    page.evaluate("()=>MINDEX_SERVER_STORAGE.setItem('local','mindex.music.fadeStop','false')")
                    page.evaluate('()=>MINDEX_SERVER_STORAGE.flush()')
                    # flush can join an older batch; wait for queued follow-up writes as well.
                    page.wait_for_function('!MINDEX_SERVER_STORAGE.pending')
                    page.reload()
                    page.wait_for_function("typeof state==='object' && !document.body.classList.contains('ui-booting')")
                    prepare_server_state_fixture(page)
                    assert page.evaluate("localStorage.getItem('mindex.music.fadeStop')") is None
                    assert not page.evaluate('state.serviceMusic.fadeStopEnabled'), 'explicit opt-out lost on reload'
                finally:browser.close()
    finally:server.shutdown();server.server_close()

if __name__=='__main__':main()
