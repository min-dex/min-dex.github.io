"""Offline desktop shell tab visibility and existing tab lifecycle regression."""
import os
from datetime import datetime, timezone
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright, prepare_server_state_fixture


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page(viewport={'width': 1440, 'height': 900})
                page.route('**/*supabase*/**', lambda route: route.abort())
                page.clock.set_fixed_time(datetime(2026,11,28,15,tzinfo=timezone.utc))
                page.goto(url + '?mindexSmokeRaw=1', wait_until='load')
                page.wait_for_function("typeof renderPageTabs === 'function'")
                prepare_server_state_fixture(page)
                page.locator('#bootStatus').wait_for(state='hidden')
                page.evaluate("""()=>{
                  if(!document.documentElement.hasAttribute('data-christmas'))throw Error('Seoul season boundary');
                  const brand=document.querySelector('.topbar-brand-icon');
                  const mark=getComputedStyle(brand).backgroundImage;
                  if(!mark.includes('mindex-christmas.svg') || !document.querySelector('.mindex-boot-cross').src.includes('mindex-christmas.svg')
                    || !document.querySelector('link[rel="icon"]').href.includes('mindex-christmas-32.png'))throw Error('Christmas mark mismatch');
                  const body=document.body, priorModule=body.dataset.module, priorTheme=body.dataset.theme;
                  const track=document.querySelector('.primary-switcher'), pane=document.querySelector('.detail-pane');
                  const luminance=color=>{
                    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
                    const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
                    const [r,g,b]=ctx.getImageData(0,0,1,1).data;
                    return .2126*r+.7152*g+.0722*b;
                  };
                  for(const theme of ['light','dark']){
                    body.dataset.theme=theme;
                    const trackL=luminance(getComputedStyle(track).backgroundColor);
                    const paneL=luminance(getComputedStyle(pane).backgroundColor);
                    if(paneL-trackL<(theme==='dark'?10:24))throw Error('Empty tab lane contrast');
                    if(!getComputedStyle(track).boxShadow.includes('inset'))throw Error('Empty tab lane stroke missing');
                  }
                  const workspace=document.querySelector('.workspace');
                  if(getComputedStyle(workspace,'::before').animationName!=='none')throw Error('Snow appeared outside controller');
                  body.dataset.module='presenter';
                  const snow=getComputedStyle(workspace,'::before');
                  if(snow.animationName!=='christmas-controller-snow'||snow.animationDuration!=='36s'||snow.pointerEvents!=='none')throw Error('Controller snow contract');
                  window.restoreChristmasFixture=()=>{body.dataset.module=priorModule;body.dataset.theme=priorTheme;};
                }""")
                page.emulate_media(reduced_motion='reduce')
                assert page.locator('.workspace').evaluate("e=>getComputedStyle(e,'::before').animationName") == 'none'
                page.emulate_media(reduced_motion='no-preference')
                page.evaluate("restoreChristmasFixture()")
                for spec in (
                    (datetime(2026,11,28,14,59,59,tzinfo=timezone.utc),'',False),
                    (datetime(2027,1,5,14,59,59,tzinfo=timezone.utc),'',True),
                    (datetime(2027,1,5,15,tzinfo=timezone.utc),'',False),
                    (datetime(2026,12,1,tzinfo=timezone.utc),'&output=presenter',False),
                ):
                    boundary = browser.new_page()
                    boundary.route('**/*supabase*/**', lambda route: route.abort())
                    boundary.clock.set_fixed_time(spec[0])
                    boundary.goto(url+'?mindexSmokeRaw=1'+spec[1],wait_until='domcontentloaded')
                    assert boundary.locator('html').evaluate("e=>e.hasAttribute('data-christmas')") == spec[2]
                    boundary.close()
                page.evaluate('''() => {
                  confirmSaveBeforeLeaving=async()=>true;
                  state.pageTabs=Array.from({length:5},()=>newPageTab({module:'home'}));
                  state.pageTabIndex=4; renderPageTabs();
                }''')
                page.mouse.move(0, 800)
                assert page.locator('.page-tab.active .page-tab-close').is_visible()
                assert not page.locator('.page-tab:not(.active) .page-tab-close').first.is_visible()
                assert page.locator('.page-tab.active .page-tab-close').bounding_box()['width'] == 28
                assert page.locator('.page-tab.active').evaluate("e=>getComputedStyle(e).paddingInlineEnd") == '40px'
                for refresh in ('renderPageTabs()', 'renderPageTabTitle()', 'syncBrowserHistory({replace:true})'):
                    page.evaluate(refresh)
                    assert page.locator('.page-tab-close svg[data-lucide="x"]').count() == 5, (engine, refresh)
                    assert page.locator('.page-tab-close i').count() == 0
                    active = page.locator('.page-tab.active')
                    active.hover()
                    icon = active.locator('.page-tab-close svg')
                    assert icon.is_visible() and icon.bounding_box()['width'] == 14
                    page.mouse.move(0, 800)
                    active.focus()
                    assert icon.is_visible(), 'Keyboard focus must reveal the close icon'
                page.evaluate("state.pageTabs[0].label='MINDEX';persistPageTabsState()")
                page.evaluate('MINDEX_SERVER_STORAGE.flush()')
                page.reload(wait_until='load')
                page.wait_for_function("typeof renderPageTabs === 'function' && !document.body.classList.contains('ui-booting')")
                prepare_server_state_fixture(page)
                page.evaluate('readPageTabsState();renderPageTabs()')
                page.wait_for_function("typeof state !== 'undefined' && state.pageTabs.length===5")
                assert page.locator('.page-tab span').all_text_contents() == ['홈'] * 5
                assert page.locator('.page-tab.active').evaluate("e=>getComputedStyle(e).fontSize") == '14px'
                assert page.locator('.page-tab.active').evaluate("e=>getComputedStyle(e).backgroundSize") == '1px 100%, 1px 100%'
                assert page.evaluate("sanitizePageTab({label:'보존할 이름',snapshot:{module:'praise'}}).label") == '보존할 이름'
                page.wait_for_function("!document.body.classList.contains('ui-booting')")
                page.locator('#bootStatus').wait_for(state='hidden')
                page.locator('.page-tab.active').hover()
                page.screenshot(path=f'/private/tmp/mindex-home-tabs-{engine}.png')
                for width in (560, 390, 320, 768, 1440, 390):
                    page.set_viewport_size({'width': width, 'height': 900})
                    page.wait_for_timeout(150)
                    result = page.evaluate('''() => {
                      const rect=s=>document.querySelector(s).getBoundingClientRect();
                      const tabs=rect('.page-tabs'),active=rect('.page-tab.active');
                      const bar=rect('.topbar'),actions=rect('.topbar-actions');
                      return {barHeight:bar.height,tabsWidth:tabs.width,
                        // Fixed-width tabs can exceed the remaining rail on the 700px canvas.
                        activeVisible:Math.min(active.right,tabs.right)-Math.max(active.left,tabs.left)>=Math.min(active.width,tabs.width)-1,
                        sameRow:tabs.top>=bar.top && tabs.bottom<=bar.bottom+1
                          && actions.top>=bar.top && actions.bottom<=bar.bottom+1,
                        sidebarTop:rect('.nav-sidebar').top,
                        canvasWidth:rect('.app-shell').width,
                        overflow:Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)>innerWidth,
                        modules:[...document.querySelectorAll('.module-switcher-tab')].every(e=>{
                          const r=e.getBoundingClientRect();return r.width>0 && r.left>=0 && r.right<=actions.left+1;
                        })};
                    }''')
                    assert result['overflow'] == (width < 700), (engine, width, result)
                    assert result['canvasWidth'] == max(width,700), result
                    assert result['tabsWidth'] > 0, (width, result)
                    assert result['barHeight'] == 50, (width, result)
                    assert result['activeVisible'] and result['sameRow'] and result['modules'], result
                    assert result['sidebarTop'] == 50, result
                page.locator('.page-tabs').evaluate('(e)=>e.scrollLeft=0')
                page.locator('[data-page-tab-index="0"]').click()
                page.wait_for_function('state.pageTabIndex === 0')
                assert page.locator('.page-tab.active').get_attribute('data-page-tab-index') == '0'
                page.locator('[data-page-tab-close="0"]').click()
                page.wait_for_function('state.pageTabs.length === 4')
                page.locator('#pageTabAddBtn').click()
                page.wait_for_function('state.pageTabs.length === 5 && state.pageTabIndex === 1')
                page.evaluate('MINDEX_SERVER_STORAGE.flush()')
                page.reload(wait_until='load')
                page.wait_for_function("typeof renderPageTabs === 'function' && !document.body.classList.contains('ui-booting')")
                prepare_server_state_fixture(page)
                page.evaluate('readPageTabsState();renderPageTabs()')
                page.wait_for_function('typeof state !== "undefined" && state.pageTabs.length === 5 && state.pageTabIndex === 1')
                page.locator('.page-tab.active').wait_for(state='visible')
                print('PASS desktop tabs at 320/390/560, desktop resize, switch/close/add/reload', engine)
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
