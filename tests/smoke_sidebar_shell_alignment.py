import os
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, local_url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page(reduced_motion='reduce')
                page.route('**/*supabase*/**', lambda route: route.abort())
                page.goto(os.environ.get('MINDEX_TEST_URL', local_url), wait_until='domcontentloaded')
                page.wait_for_function("typeof render === 'function' && !document.body.classList.contains('ui-booting')")
                for width in (390, 560, 800, 900, 901, 1200, 1440):
                    page.set_viewport_size({'width': width, 'height': 900})
                    result = page.evaluate('''() => {
                      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
                      return ['praise','scripture','presenter','manuals','service'].map(module=>{
                        state.module=module;document.body.dataset.module=module;
                        const nav=document.querySelector('.nav-sidebar'), side=document.querySelector('.sidebar');
                        const rect=side.getBoundingClientRect(), outer=nav.getBoundingClientRect();
                        const top=document.querySelector('.topbar').getBoundingClientRect().bottom;
                        check(Math.abs(rect.top-top)<1,module+' double top offset '+rect.top);
                        check(Math.abs(rect.top-outer.top)<1,module+' panel outside navigation');
                        check(Math.abs(rect.bottom-outer.bottom)<1,module+' panel height');
                        check(getComputedStyle(side).position!=='fixed',module+' nested fixed panel');
                        const search=document.getElementById('searchInput');
                        const box=search.parentElement.getBoundingClientRect();
                        const left=box.left-rect.left-side.clientLeft, right=side.clientWidth-left-box.width;
                        check(left>0 && Math.abs(left-right)<1,module+' search insets '+left+'/'+right);
                        search.focus();check(document.activeElement===search,'search not focusable');
                        check(getComputedStyle(nav).position!=='fixed',module+' overlay navigation');
                        check(getComputedStyle(nav).visibility==='visible',module+' hidden navigation');
                        check(Math.abs(rect.width-260)<1,module+' sidebar width');
                        const detail=document.querySelector('.detail-pane').getBoundingClientRect();
                        check(detail.left>=rect.right-1,module+' overlapping navigation');
                        check(document.querySelector('.topbar').getBoundingClientRect().height===50,'header height');
                        return {module,top:rect.top};
                      });
                    }''')
                    search=page.locator('#searchInput')
                    clear=page.get_by_role('button', name='검색어 지우기', exact=True)
                    assert not clear.count()
                    search.fill('긴 검색어 ' * 12)
                    assert clear.is_visible()
                    assert clear.locator('svg').count()==1
                    if width==390:
                        page.locator('.global-search-wrap').screenshot(path=f'output/sidebar-shell/mindex-search-clear-{engine}.png')
                    assert search.evaluate('e=>e.clientWidth===e.offsetWidth && parseFloat(getComputedStyle(e).paddingInlineEnd)>=28')
                    if width==390:
                        # WebKit on macOS skips buttons in standard Tab navigation.
                        if engine=='webkit':
                            clear.focus()
                        else:
                            page.keyboard.press('Tab')
                        assert clear.evaluate('e=>e===document.activeElement')
                        page.keyboard.press('Enter')
                    else:
                        clear.click()
                    assert search.evaluate("e=>document.activeElement===e && !e.value && !state.search")
                    assert not clear.count()
                    print('PASS', engine, width, result)
                page.set_viewport_size({'width': 390, 'height': 900})
                page.screenshot(path='output/sidebar-shell/mindex-sidebar-shell-' + engine + '.png')
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
