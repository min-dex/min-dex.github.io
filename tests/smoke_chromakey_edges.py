"""Measure rendered chromakey panel pixels, without connecting to production data."""
from io import BytesIO
from PIL import Image
import smoke_app
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    smoke_app.extract_supa_config = lambda: ('', '')
    server, url = start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ['chromium', 'webkit']:
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                try:
                    for width, dpr in [(1280, 1), (1920, 1), (3840, 1), (1920, 2)]:
                        page = browser.new_page(viewport={'width': width, 'height': width * 9 // 16}, device_scale_factor=dpr)
                        page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url.rsplit("/", 1)[0] + "/") else r.abort())
                        page.goto(url + '?output=presenter', wait_until='domcontentloaded')
                        page.wait_for_function("typeof renderPresenterCitationTabSlide === 'function' && typeof state !== 'undefined'")
                        rects = page.evaluate('''async () => {
                            const scripture = {type:'scripture', scriptureContext:'citation-chromakey', referenceBook:'요한복음', referenceRange:'3:16', scriptureVerse:16, text:'요 3:16   하나님이 세상을 이처럼 사랑하사'};
                            const readingTitle = presenterScriptureReadingTitleSlide(
                                {id:'reading', assignee:'봉독자'}, {sectionKey:'scripture_reading'}, 0, '로마서 8:12–17');
                            const address = renderPresenterCitationTabSlide(scripture);
                            const reader = renderPresenterReadingAssigneeTab(readingTitle);
                            document.body.innerHTML = '<div class="presenter-output-root"><div class="presenter-slide presenter-slide--scripture">' + address + reader + '</div></div>';
                            await document.fonts.ready;
                            return [...document.querySelectorAll('.presenter-citation-tab')].map(tab=>{
                                const bounds=tab.getBoundingClientRect(), style=getComputedStyle(tab);
                                return {left:bounds.left, right:bounds.right, top:bounds.top, text:tab.textContent,
                                    radius:[style.borderTopLeftRadius, style.borderTopRightRadius]};
                            });
                        }''')
                        assert [tab['text'] for tab in rects] == ['요한복음 3:16', '봉독자'], rects
                        image = Image.open(BytesIO(page.screenshot())).convert('RGB')
                        for index, rect in enumerate(rects):
                            assert rect['radius'] == ['0px', '0px'], rect
                            edge = round(rect['right' if index == 0 else 'left'] * dpr)
                            top = round(rect['top'] * dpr)
                            size = round(8 * dpr)
                            # The entire former rounded corner is white on the inside.
                            inside = (edge - size - 1, edge - 1) if index == 0 else (edge + 1, edge + size + 1)
                            outside = (edge + 1, edge + size + 1) if index == 0 else (edge - size - 1, edge - 1)
                            for span, expected in [(inside, (255, 255, 255)), (outside, (0, 255, 0))]:
                                colors = set(image.crop((span[0], top + 1, span[1], top + size)).getdata())
                                assert colors == {expected}, (engine, width, dpr, index, colors)
                        page.close()
                    print('PASS', engine, '720p/1080p/4K/Retina: white square corners and green outside both tabs')
                finally:
                    browser.close()
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
