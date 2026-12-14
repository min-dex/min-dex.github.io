from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ("chromium","webkit"):
            browser = launch_chromium(p) if engine=="chromium" else p.webkit.launch()
            page = browser.new_page(viewport={'width': 600, 'height': 300})
            page.route('**/*supabase*/**', lambda route: route.abort())
            page.goto(url, wait_until='domcontentloaded')
            page.wait_for_function("typeof renderPresenterControlsTop==='function'")
            for theme in ['light', 'dark']:
                for width in [230, 296, 366]:
                    for count in [0, 93, 1120]:
                        result = page.evaluate("""({theme,width,count})=>{
                          applyTheme(theme);document.body.classList.remove('ui-booting');
                          const service={id:'nav-fixture',type_id:'sunday-second',date:'2026-09-20'};
                          isPresenterOutputWindowOpen=()=>false;
                          const template=document.createElement('div');
                          template.innerHTML=renderPresenterControlsTop(service,Array.from({length:count},()=>({})),false,0);
                          document.body.innerHTML='<div class="svc-presenter-side-panel" id="fixture"></div>';
                          const host=document.querySelector('#fixture');
                          host.style.cssText='margin:20px;width:'+width+'px;background:var(--sidebar-bg)';
                          host.append(template.querySelector('.svc-presenter-main'));refreshIcons(host);
                          const row=host.firstElementChild;
                          const els=[...row.querySelectorAll('input,button')];
                          const bounds=els.map(el=>el.getBoundingClientRect());
                          if(bounds.some(r=>r.height!==35 || Math.abs(r.top-bounds[0].top)>1)) throw Error('Misaligned control');
                          for(let i=1;i<bounds.length;i++) if(bounds[i].left<bounds[i-1].right) throw Error('Overlap');
                          if(bounds.slice(1).some(r=>r.width!==35)) throw Error('Non-square command');
                          if(row.scrollWidth>row.clientWidth || host.scrollWidth>host.clientWidth) throw Error('Overflow');
                          if(row.querySelector('[data-presenter-jump-button]')) throw Error('Redundant jump button');
                          const input=row.querySelector('[data-presenter-jump-input]');
                          if(!input.getAttribute('aria-label') || input.disabled!==(count===0)) throw Error('Input accessibility/disabled state');
                          return true;
                        }""", {'theme': theme, 'width': width, 'count': count})
                        assert result
                page.locator('#fixture').screenshot(path=f'/tmp/mindex-slide-navigation-{engine}-{theme}.png')
            browser.close()
            print('PASS navigation grouping, 35px alignment, 0/93/1120 counts, 3 widths, both themes')
finally:
    server.shutdown()
