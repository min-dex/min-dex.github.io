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
              getBuildInfo:async()=>({version:'1.2.18'}),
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
            page.goto(url)
            page.wait_for_function("window.MindexOfflineWorship && !document.body.classList.contains('ui-booting')")
            page.evaluate("""()=>{
              state.client=null;state.connectionError='offline';state.services=[];
              state.module='home';renderDetail();
            }""")
            page.get_by_role('button',name='내려받은 예배').click()
            page.get_by_role('button',name='2026-12-13 · 어린이부 예배').click()
            page.locator('.offline-worship-heading').wait_for()
            assert page.locator('#saveAllBtn').is_disabled()
            page.locator('[data-presenter-action="open"]').first.click()
            page.wait_for_function("window.outputOpened && state.presenter.slides.length===2")
            assert page.evaluate("presenterStatePayload().serviceTitle") == '어린이부 예배'
            assert page.evaluate("state.presenter.index") == 0
            page.locator('[data-presenter-action="next"]:visible').first.click()
            page.wait_for_function("state.presenter.index===1")
            print('PASS reopen offline worship, cloud save disabled, desktop output and next slide')
        finally:
            browser.close()
finally:
    server.shutdown()
