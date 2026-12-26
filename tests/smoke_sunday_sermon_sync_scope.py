"""Keep first-service sermon content independent from second/third services."""

from smoke_app import launch_chromium, start_local_app_server, sync_playwright


server, url = start_local_app_server()
try:
    with sync_playwright() as playwright:
        for engine in ("chrome", "webkit"):
            browser = launch_chromium(playwright) if engine == "chrome" else playwright.webkit.launch()
            page = browser.new_page()
            page.route("**/*supabase*/**", lambda route: route.abort())
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("typeof normalizeServiceItem === 'function' && typeof sundaySharedContentTypesForItem === 'function' && typeof renderPresenterSharedLink === 'function' && typeof renderPresenterBoardItemActions === 'function'")
            print(engine, page.evaluate("""() => {
              const check = (value, label) => { if (!value) throw Error(label); };
              const first = { id: '__first__', type_id: 'sunday-first', date: '2099-07-05' };
              const second = { id: '__second__', type_id: 'sunday-second', date: '2099-07-05' };
              const third = { id: '__third__', type_id: 'sunday-main', date: '2099-07-05' };
              const sermon = normalizeServiceItem({
                service_id: first.id, label: '설교', raw_title: '독립 설교',
                _worshipSectionKey: 'sermon', _worshipSlotKey: 'sermon.title',
                memo: serializeServiceItemMemo({ elementType: 'title_person', inputMode: 'text' }),
              });
              const reading = normalizeServiceItem({
                service_id: first.id, label: '성경봉독', raw_title: '요 3:16',
                _worshipSectionKey: 'scripture_reading', _worshipSlotKey: 'word.reading',
                memo: serializeServiceItemMemo({ elementType: 'scripture_body', inputMode: 'scripture' }),
              });
              check(sundaySharedContentTypesForItem(sermon, first).length === 0, 'first sermon must be independent');
              check(JSON.stringify(sundaySharedContentTypesForItem(sermon, second)) === JSON.stringify(['sunday-second', 'sunday-main']), 'second sermon must link only to third');
              check(JSON.stringify(sundaySharedContentTypesForItem(sermon, third)) === JSON.stringify(['sunday-second', 'sunday-main']), 'third sermon must link only to second');
              for (const slot of ['word.reading', 'word.body']) {
                const body={...reading,_worshipSlotKey:slot};
                check(sundaySharedContentTypesForItem(body, first).length===0,'first reading must be independent: '+slot);
                for(const service of [second,third]) {
                  check(JSON.stringify(sundaySharedContentTypesForItem(body,service))===JSON.stringify(['sunday-second','sunday-main']),'reading must link only second/third: '+slot);
                }
              }
              state.services = [first,second,third];
              const link = renderPresenterSharedLink;
              check(!link(sermon, first), 'independent first');
              check(renderPresenterBoardItemActions(second.id,{service:second,item:sermon,index:0}).includes('↔ 3부 설교'), 'controller sermon');
              check(link(reading,third).includes('↔ 2부 성경봉독'), 'reading');
              const praise = normalizeServiceItem({label:'찬양 3',_worshipSlotKey:'praise.song.3',_worshipSectionKey:'praise',
                memo: serializeServiceItemMemo({elementType:'praise'})});
              const hymn = {...praise,label:'찬송',_worshipSlotKey:'hymn.main',_worshipSectionKey:'hymn_praise'};
              check(link(praise,second).includes('→ 3부 찬송') && link(praise,second).includes('↔ 1부'), 'praise directions');
              check(link(hymn,third).includes('← 2부 찬양 3') && !link(hymn,third).includes('연동 ↔'), 'receive only');
              third.alias='온세대 찬양예배';
              check(link(sermon,second).includes('별도 편집') && !link(reading,third).includes('↔'), 'special service');
              third.alias='';
              third.date='2099-07-12';
              check(!link(sermon,second),'different week');
              third.date=second.date;
              state.loadedWorshipServiceIds.add(third.id);
              state.serviceItems[third.id]=[reading,reading];
              check(!link(reading,second) && !link(sermon,second),'ambiguous or missing');
              return 'PASS first sermon stays independent; second and third stay linked';
            }"""), flush=True)
            browser.close()
finally:
    server.shutdown()
