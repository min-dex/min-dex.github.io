"""Restore a native-prepared deck in an isolated renderer with no network reads."""
import os
from urllib.parse import urlsplit
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'
from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as playwright:
        browser = launch_chromium(playwright)
        try:
            page = browser.new_page(viewport={'width': 1440, 'height': 900})
            page.route('**/*', lambda route: route.continue_() if
                       urlsplit(route.request.url).netloc == urlsplit(url).netloc
                       and route.request.method == 'GET' else route.abort())
            page.add_init_script("""window.mindexElectron={
              isDesktop:true,platform:'darwin',
              getBuildInfo:async()=>({version:'1.3.0'}),
              prepareOfflineWorship:async()=>{throw Error('unexpected write')},
              listOfflineWorship:async()=>[{id:'saved', date:'2026-12-13',title:'어린이부 예배'}],
              openOfflineWorship:async()=>({
                id:'saved',date:'2026-12-13',title:'어린이부 예배',preparedAt:1797120000000,
                payload:{serviceType:'children',serviceTitle:'어린이부 예배',chromakey:false,backgroundImages:[],
                  slides:[{id:'a',type:'title-content',layout:'center_text',title:'제목',text:'제목'},
                    {id:'b',type:'title-content',layout:'center_text',title:'두 번째',text:'두 번째'}]},
              }),
              openPresenterOutput:async options=>{window.outputOpened=options;return {ok:true}},
            };""")
            calls = []
            def quota(route):
                calls.append(route.request.method)
                route.fulfill(status=503, headers={'x-mindex-d1':'daily-limit','retry-after':'3600'},
                              json={'code':'D1_DAILY_LIMIT','message':'quota'})
            page.route('**/rest/v1/**', quota)
            page.goto(url)
            page.wait_for_function("window.MindexOfflineWorship && !document.body.classList.contains('ui-booting')")
            page.evaluate("""()=>{
              window.writes=[];
              mindexElectron.prepareOfflineWorship=async snapshot=>{
                writes.push(structuredClone(snapshot));return {preparedAt:42};
              };
              mindexElectron.openOfflineWorship=async()=>({...writes[0],preparedAt:42});

      const sid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';state.client={};state.serviceError='';state.connectionError='';
      state.services=[{id:sid,type_id:'fixture',date:'2026-10-25',title:'주일예배'}];
      state.serviceTypes=[{id:'fixture',name:'주일예배'}];
      state.serviceItems={[sid]:Array.from({length:12},(_,i)=>'설교 제목 '+i).map((title,i)=>({id:'focus-'+i,service_id:sid,label:'설교',raw_title:title,sort_order:i+1,_worshipSectionKey:'sermon',_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'title',inputMode:'manual',outputMode:'title'})}))};
      state.loadedWorshipServiceIds=new Set([sid]);state.selectedServiceId=sid;state.module='presenter';document.body.dataset.module='presenter';state.loading=false;
      renderServiceList();renderPresenterDetail();
            }""")
            page.wait_for_function("window.writes.length===1",timeout=5000)
            assert page.evaluate("writes[0].automatic && writes[0].payload.slides.length>=12")
            page.evaluate("renderPresenterDetail();renderPresenterDetail()")
            page.wait_for_timeout(1000)
            assert page.evaluate("writes.length===1")
            page.evaluate("state.dirty.service=true")
            page.context.set_offline(True)
            assert not page.evaluate("MindexOfflineWorship.canStart(state.selectedServiceId)")
            page.evaluate("state.dirty.service=false")
            assert page.evaluate("MindexOfflineWorship.canStart(state.selectedServiceId)")
            page.locator('[data-presenter-action="open"]:visible').first.click(timeout=4000)
            page.wait_for_function("window.outputOpened && MindexOfflineWorship.usingLocal(state.selectedServiceId)",timeout=4000)
            page.locator('[data-presenter-action="next"]:visible').first.click(timeout=4000)
            page.wait_for_function("state.presenter.index===1",timeout=4000)
            assert page.evaluate("writes.length===1 && MindexOfflineWorship.usingLocal(state.selectedServiceId)")
            assert page.evaluate("presenterStatePayload().slides.length===writes[0].payload.slides.length")
            print("PASS auto-cache on open, one write, offline launch and navigation on original service",flush=True)
            page.context.set_offline(False)
            page.reload()
            page.wait_for_function("window.MindexOfflineWorship && !document.body.classList.contains('ui-booting')")
            page.evaluate("""()=>{
              window.MINDEX_BACKEND='local-d1';
              state.config={url:location.origin,anonKey:'local-adapter',authRequired:false};
              connectClient();
              window.quotaClient=state.client;
              return quotaClient.rpc('test_read').then(({error})=>{
                if(error?.code!=='D1_DAILY_LIMIT')throw Error('daily limit missing');
              });
            }""")
            assert calls == ['POST']
            assert not page.locator('button:text-is("다운로드본 열기")').count()
            page.get_by_role('button',name='내려받은 예배').click()
            page.get_by_role('button',name='2026-12-13 · 어린이부 예배').click()
            page.locator('.offline-worship-heading').wait_for()
            assert page.locator('#saveAllBtn').is_disabled()
            page.locator('[data-presenter-action="open"]').first.click()
            page.wait_for_function("window.outputOpened && state.presenter.slides.length===2")
            assert page.evaluate("presenterStatePayload().serviceTitle") == '어린이부 예배'
            assert page.evaluate("state.presenter.index") == 0
            page.context.set_offline(True)
            page.locator('[data-presenter-action="next"]:visible').first.click()
            page.wait_for_function("state.presenter.index===1")
            assert page.evaluate("""async()=>{
              for (let i=0;i<10;i++){
                const {error}=await quotaClient.rpc('test_save');
                if(error?.code!=='D1_DAILY_LIMIT')return false;
              }
              return state.presenter.index===1 && state.presenter.slides.length===2;
            }""")
            assert calls == ['POST'], calls
            page.context.set_offline(False)
            page.evaluate("d1PausedUntil=Date.now()-1")
            page.evaluate("async()=>{await quotaClient.rpc('test_read')}")
            assert calls == ['POST','POST']
            page.reload()
            page.wait_for_function("window.MindexOfflineWorship && !document.body.classList.contains('ui-booting')")
            page.context.set_offline(True)
            page.get_by_role('button',name='내려받은 예배').first.click(timeout=5000)
            page.get_by_role('button',name='2026-12-13 · 어린이부 예배').click(timeout=5000)
            page.locator('.offline-worship-heading').wait_for(timeout=5000)
            page.locator('[data-presenter-action="open"]').first.click()
            page.wait_for_function("window.outputOpened && state.presenter.slides.length===2")
            assert page.evaluate("state.presenter.index") == 0
            print('PASS reopen offline worship, cloud save disabled, desktop output and next slide')
        finally:
            browser.close()
finally:
    server.shutdown()
