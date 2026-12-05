"""Bulletin printing must use two full A4 sheets at every scroll position."""
from urllib.parse import urljoin
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                page = browser.new_page(viewport={'width': 390, 'height': 800})
                # Keep the Safari sheets mounted while validating print media.
                page.add_init_script("window.print = () => { window.printInvoked=true; }")
                page.goto(urljoin(url, '/tests/fixtures/shell-print.html'))
                assert page.locator('.app-shell').evaluate('(e)=>e.getBoundingClientRect().width') == 700
                page.locator('.bulletin-canvas').evaluate('e=>{e.scrollTop=e.scrollHeight}')
                page.locator('[data-bulletin-print]:not([disabled])').wait_for()
                assert page.locator('.nav-sidebar').evaluate("""e=>!e.dispatchEvent(new KeyboardEvent('keydown',
                  {key:'p',metaKey:true,bubbles:true,cancelable:true}))""")
                if engine == 'webkit':
                    page.wait_for_function('window.printInvoked===true')
                    assert page.locator('.bulletin-print-frame').count() == 0
                    assert page.locator('.bulletin-print-document').is_hidden()
                    page.emulate_media(media='print')
                    sheets = page.locator('.bulletin-print-document > svg')
                    assert sheets.count() == 2 and page.locator('.app-shell').is_hidden()
                    boxes = sheets.evaluate_all('(pages)=>pages.map(page=>{const r=page.getBoundingClientRect();return [r.x,r.y,r.width,r.height,getComputedStyle(page).breakAfter]})')
                    assert abs(boxes[0][0]) < 1 and abs(boxes[0][1]) < 1 and abs(boxes[1][1]-793.7) < 1, boxes
                    assert all(abs(box[2]-1122.52)<1 and abs(box[3]-793.7)<1 for box in boxes), boxes
                    assert [box[4] for box in boxes] == ['page','auto'], boxes
                    page.evaluate("window.dispatchEvent(new Event('afterprint'))")
                    page.emulate_media(media='screen')
                    assert page.locator('.bulletin-print-document').count() == 0
                    assert page.locator('.app-shell').is_visible()
                    assert page.title() == '주보 인쇄 검증'
                    print('PASS Safari full top-level A4 pages and shell restoration', engine)
                    browser.close()
                    continue
                frame = page.frame_locator('.bulletin-print-frame')
                frame.locator('svg').first.wait_for()
                assert frame.locator('svg').count() == 2
                result = frame.locator('body').evaluate("""e => ({
                  min:getComputedStyle(e).minWidth,
                  shell:!!e.querySelector('.app-shell'),
                  pages:[...e.querySelectorAll('svg')].map(p=>({
                    width:p.getBoundingClientRect().width,height:p.getBoundingClientRect().height}))
                })""")
                assert result['min'] == '0px' and not result['shell'], result
                assert all(abs(p['width']-1122.52)<1 and abs(p['height']-793.7)<1 for p in result['pages']), result
                assert page.locator('.app-shell').evaluate('(e)=>e.getBoundingClientRect().width') == 700
                print('PASS current bulletin print iframe isolation and two A4 landscape pages', engine)
                browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
