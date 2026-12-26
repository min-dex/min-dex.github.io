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
                  const standardMark = el => {
                    const style=getComputedStyle(el);
                    return (style.maskImage.includes('mindex-cross.svg') && style.backgroundColor==='rgb(255, 255, 255)' && style.backgroundImage==='none')
                      || style.backgroundImage.includes('favicon.svg?v=epiphany');
                  };
                  if(!standardMark(document.querySelector('.topbar-brand-icon'))
                    || !standardMark(document.querySelector('.mindex-boot-cross'))
                    || !document.querySelector('link[rel="icon"]').href.endsWith('/favicon-dawn.png?v=epiphany'))throw Error('Epiphany mark mismatch');
                  const box=selector=>{
                    const {width,height}=document.querySelector(selector).getBoundingClientRect();
                    return `${width}x${height}`;
                  };
                  if(box('.topbar-brand')!==box('.module-switcher-tab')
                    || box('.topbar-brand-icon')!==box('.module-switcher-tab svg'))throw Error('Home slot or icon differs from its peers');
                  const home=document.querySelector('.topbar-brand');
                  const neighbor=document.querySelector('.module-switcher-tab');
                  const current=home.getAttribute('aria-current'), active=neighbor.classList.contains('active');
                  home.setAttribute('aria-current','page');
                  neighbor.classList.add('active');
                  const indicator=el=>getComputedStyle(el,'::after');
                  if(indicator(home).content==='none' || indicator(home).height!==indicator(neighbor).height
                    || indicator(home).backgroundColor!==indicator(neighbor).backgroundColor
                    || getComputedStyle(home).cursor!==getComputedStyle(neighbor).cursor)throw Error('Home active and pointer treatment differs');
                  if(current===null) home.removeAttribute('aria-current');else home.setAttribute('aria-current',current);
                  neighbor.classList.toggle('active',active);
                  const body=document.body, priorModule=body.dataset.module, priorTheme=body.dataset.theme;
                  const track=document.querySelector('.primary-switcher'), pane=document.querySelector('.detail-pane');
                  const channels=color=>{
                    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
                    const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
                    return ctx.getImageData(0,0,1,1).data;
                  };
                  const luminance=color=>{const [r,g,b]=channels(color);return .2126*r+.7152*g+.0722*b;};
                  let lightBoundary;
                  for(const theme of ['light','dark']){
                    body.dataset.theme=theme;
                    const lane=getComputedStyle(track), topbar=getComputedStyle(document.querySelector('.topbar'));
                    const trackL=luminance(lane.backgroundColor);
                    const paneL=luminance(getComputedStyle(pane).backgroundColor);
                    if(paneL-trackL<(theme==='dark'?10:24))throw Error('Empty tab lane contrast');
                    if(lane.boxShadow!=='none'||lane.backgroundImage!=='none'||topbar.boxShadow!=='none'||topbar.backgroundImage!=='none')throw Error('Extra tab lane stroke');
                    const edge=getComputedStyle(document.querySelector('.app-shell'),'::after');
                    if(edge.width!=='1px')throw Error('Left panel boundary width');
                    const edgeL=luminance(edge.backgroundColor);
                    if(theme==='light')lightBoundary=edgeL;
                    else if(edgeL>=lightBoundary || edgeL>paneL+60)throw Error('Dark panel boundary uses light tone');
                    for(const card of document.querySelectorAll('.home-module')){
                      const style=getComputedStyle(card);
                      if(style.borderTopWidth!=='1px'||style.borderTopColor!==edge.backgroundColor)throw Error('Panel/card edge differs');
                    }
                    for(const heading of document.querySelectorAll('.sidebar .service-sidebar-head')){
                      if(getComputedStyle(heading).borderBottomWidth!=='0px')throw Error('Sidebar horizontal stroke');
                    }
                    home.setAttribute('aria-current','page');
                    const [red,green,blue]=channels(indicator(home).backgroundColor);
                    if(indicator(home).height!=='2px'||red<=blue||blue<=green)throw Error('Pink active module underline');
                  }
                  if(current===null) home.removeAttribute('aria-current');else home.setAttribute('aria-current',current);
                  const workspace=document.querySelector('.workspace');
                  body.dataset.module='presenter';
                  for(const theme of ['light','dark']){
                    body.dataset.theme=theme;
                    const style=getComputedStyle(workspace,'::before');
                    if(style.animationName!=='none'||style.content!=='none')throw Error('Unexpected controller background layer');
                  }
                  body.dataset.module=priorModule;
                  body.dataset.theme=priorTheme;
                }""")
                for date, params in (
                    (datetime(2026,12,25,tzinfo=timezone.utc), ''),
                    (datetime(2026,12,25,tzinfo=timezone.utc), '&output=presenter'),
                    (datetime(2027,1,6,tzinfo=timezone.utc), ''),
                ):
                    boundary = browser.new_page()
                    boundary.route('**/*supabase*/**', lambda route: route.abort())
                    boundary.clock.set_fixed_time(date)
                    boundary.goto(url+'?mindexSmokeRaw=1'+params,wait_until='domcontentloaded')
                    assert boundary.locator('html').evaluate("e=>!e.hasAttribute('data-christmas')")
                    assert boundary.locator('html').evaluate(
                        "e=>e.classList.contains('presenter-output-document')"
                    ) == bool(params)
                    assert boundary.locator('link[rel=icon]').get_attribute('href') == './assets/favicon-dawn.png?v=epiphany'
                    boundary.close()
                remote = browser.new_page()
                remote.route('**/*supabase*/**', lambda route: route.abort())
                remote.goto(url.replace('index.html', 'remote.html'), wait_until='load')
                assert remote.locator('.brand-mark').evaluate(
                    "el=>getComputedStyle(el).backgroundImage.includes('favicon.svg?v=epiphany') || (getComputedStyle(el).maskImage.includes('mindex-cross.svg') && getComputedStyle(el).backgroundColor==='rgb(255, 255, 255)')"
                )
                assert remote.locator('link[rel=icon]').get_attribute('href') == 'assets/favicon-dawn.png?v=epiphany'
                remote.close()
                page.evaluate('''() => {
                  confirmSaveBeforeLeaving=async()=>true;
                  state.pageTabs=Array.from({length:5},()=>newPageTab({module:'home'}));
                  state.pageTabIndex=4; renderPageTabs();
                  const activeTab=refs.pageTabs.querySelector('.page-tab.active');
                  renderPageTabs();
                  if (!activeTab || activeTab!==refs.pageTabs.querySelector('.page-tab.active')) throw Error('unchanged tab replaced');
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
                assert page.locator('.page-tab.active').evaluate("e=>getComputedStyle(e).backgroundImage") == 'none'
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
                page.evaluate('''async () => {
                  const tabs = state.pageTabs.map(tab => tab.id);
                  const dirtyTarget = tabs[0];
                  const otherTarget = tabs[2];
                  const session = window.MINDEX_PAGE_TAB_SESSION;
                  const originalIsDirty = session.isDirty;
                  const originalRestore = session.restore;
                  const originalApply = applyBrowserHistorySnapshot;
                  const originalConfirm = confirmSaveBeforeLeaving;
                  const restored = [];
                  let release, began;
                  const suspended = new Promise(resolve => { release = resolve; });
                  const started = new Promise(resolve => { began = resolve; });
                  session.isDirty = id => id === dirtyTarget;
                  session.restore = tab => { restored.push(tab.id); };
                  state.pageTabs[0].snapshot = { module: 'praise' };
                  applyBrowserHistorySnapshot = async snapshot => {
                    if (snapshot.module === 'praise') { began(); await suspended; }
                  };
                  try {
                    const closing = closePageTab(0);
                    await started;
                    await activatePageTab(2);
                    release();
                    await closing;
                    if (state.pageTabs[state.pageTabIndex]?.id !== otherTarget
                        || state.pageTabs.map(tab => tab.id).join() !== tabs.join()) {
                      throw Error('Interrupted dirty-tab close removed a different tab');
                    }
                    if (restored.join() !== otherTarget) throw Error('Old tab applied its draft after the switch');
                    confirmSaveBeforeLeaving = async () => false;
                    await closePageTab(0);
                    if (!state.pageTabs.some(tab => tab.id === dirtyTarget)) throw Error('Cancel lost the dirty tab');
                    confirmSaveBeforeLeaving = async () => true;
                    await closePageTab(0);
                    if (state.pageTabs.map(tab => tab.id).join() !== tabs.slice(1).join()) throw Error('Confirmed close removed the wrong tab');
                  } finally {
                    release();
                    session.isDirty = originalIsDirty;
                    session.restore = originalRestore;
                    applyBrowserHistorySnapshot = originalApply;
                    confirmSaveBeforeLeaving = originalConfirm;
                  }
                }''')
                print('PASS desktop tabs at 320/390/560, desktop resize, switch/close/add/reload', engine)
                touch = browser.new_page(has_touch=True, viewport={'width': 1024, 'height': 800})
                touch.route('**/*supabase*/**', lambda route: route.abort())
                touch.goto(url, wait_until='load')
                touch.wait_for_function("typeof renderPageTabs === 'function'")
                prepare_server_state_fixture(touch)
                touch.locator('#bootStatus').wait_for(state='hidden')
                touch.evaluate("""() => {
                  state.pageTabs=[newPageTab({module:'home'}),newPageTab({module:'home'})];
                  state.pageTabIndex=1;
                  renderPageTabs();
                }""")
                close=touch.locator('.page-tab:not(.active) .page-tab-close').first
                assert close.is_visible(),touch.evaluate("['(hover:none)','(pointer:coarse)'].map(q=>matchMedia(q).matches)")
                close.tap()
                touch.wait_for_function("state.pageTabs.length===1 && state.pageTabIndex===0")
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
