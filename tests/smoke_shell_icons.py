"""Static navigation icons must hydrate without a detail view doing it for them."""
import os
os.environ['MINDEX_SMOKE_OFFLINE'] = '1'
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, url = start_local_app_server()
    origin = url.rsplit('/', 1)[0] + '/'
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                for module in ('scripture', 'praise', 'service'):
                    context = browser.new_context()
                    page = context.new_page()
                    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin) and r.request.method == 'GET' else r.abort())
                    # Exercise current source, independent of generated release metadata.
                    page.route('**/mindex-release.json*', lambda r: r.fulfill(json={'version': 'shell-icons-smoke'}))
                    page.goto(url + '?mindexSmokeRaw=1#module=' + module)
                    for phase in ('initial', 'reload'):
                        if phase == 'reload':
                            page.reload()
                        page.wait_for_function("!document.body.classList.contains('ui-booting')")
                        assert not page.evaluate('Boolean(document.body.dataset.bootFailed)')
                        page.evaluate("""()=>{
                            const host=document.createElement('div');
                            host.innerHTML='<i data-lucide="save"></i>'.repeat(2)+
                              '<i data-lucide="save" class="custom" aria-label="저장"></i>';
                            refreshIcons(host);
                            const [a,b,c]=host.children;
                            if(a.tagName!=='svg'||a===b||!a.isEqualNode(b)||!b.hasAttribute('aria-hidden')
                              ||!c.classList.contains('custom')||c.getAttribute('aria-label')!=='저장'
                              ||c.hasAttribute('aria-hidden')) throw Error('icon attributes leaked');
                        }""")
                        buttons = page.locator('.module-switcher [data-home-module]')
                        assert buttons.count() == 5
                        for button in buttons.all():
                            assert button.locator('svg').count() == 1
                            assert button.locator('i[data-lucide]').count() == 0
                            box = button.locator('svg').bounding_box()
                            assert box and box['width'] > 0 and box['height'] > 0
                        remote = page.locator('#remotePanelBtn')
                        assert remote.get_attribute('aria-label') == '원격 연결'
                        assert remote.get_attribute('title') == '원격 연결'
                        assert remote.locator('svg.lucide-smartphone').count() == 1
                        assert remote.text_content().strip() == '원격 연결'
                        assert not remote.is_visible()
                        assert page.locator('#refreshDataBtn + #saveAllBtn').count() == 1
                        metrics = page.evaluate("""() => ['refreshDataBtn', 'monitorPanelBtn'].map(id => {
                            const button = document.getElementById(id), icon = button.querySelector('svg');
                            const b = getComputedStyle(button), i = getComputedStyle(icon);
                            return [b.width, b.height, b.padding, i.width, i.height, i.strokeWidth];
                        })""")
                        assert metrics[0] == metrics[1], metrics
                        page.click('#monitorPanelBtn')
                        remote.click()
                        assert not page.locator('.monitor-panel').is_visible()
                        assert page.locator('.remote-panel').evaluate('(el) => el.open')
                        assert 'PC에서 예배 화면을 열면 코드가 표시됩니다.' in page.locator('[data-remote-status]').text_content()
                        page.locator('[data-remote-close]').click()
                        assert not page.locator('.remote-panel').evaluate('(el) => el.open')
                        print('PASS', engine, module, phase, flush=True)
                    context.close()
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
