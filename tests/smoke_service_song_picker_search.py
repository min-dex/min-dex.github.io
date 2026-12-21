import os
os.environ["MINDEX_SMOKE_OFFLINE"] = "1"
from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ('chromium', 'webkit'):
            browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
            try:
                page = browser.new_page(viewport={'width':1440,'height':1100})
                page.set_default_timeout(5000)
                page.route('**/*supabase*/**', lambda r:r.abort())
                page.goto(url, wait_until='domcontentloaded')
                page.wait_for_function("typeof scheduleServiceSongPickerPreview==='function' && !document.body.classList.contains('ui-booting')")
                page.evaluate('''() => {
                  state.config={...state.config,authRequired:false};state.client={};state.connectionError="";state.loading=false;
                  state.serviceTypes=[{id:'wednesday',name:'수요예배',fixed_items:[]}];
                  state.services=[{id:'picker-test',type_id:'wednesday',date:'2026-10-14'}];
                  state.serviceItems={'picker-test':[]};
                  state.songs=[
                    {id:'eph18',title:'성도들아 찬양하자',hymn_no:18,scripture:['에베소서 5:19'],versions:[]},
                    {id:'eph23',title:'만 입이 내게 있으면',hymn_no:23,scripture:['에베소서 5:19'],versions:[]},
                    {id:'range',title:'네 맘과 정성을 다하여서',hymn_no:218,scripture:['마태복음 22:37-39'],versions:[]}
                  ];
                  songCatalogLoaded=true;clearSearchCaches();state.module='service';
                  state.selectedServiceId='picker-test';state.selectedServiceTypeId='wednesday';
                  state.servicePrepEditorOpenId='picker-test';state.loadedWorshipServiceIds.add('picker-test');render();
                  window.beforeItems=JSON.stringify(getServiceItems('picker-test'));
                  window.beforePresenter=JSON.stringify(state.presenter);
                  window.savedSelections=[];
                  saveCommittedServiceItem=(index,id)=>savedSelections.push(getServiceItems(id)[index].song_id);
                }''')
                field = page.locator('.svc-prep-editor [data-service-item-field="raw_title"][data-service-item-index="1"]')
                buttons = page.locator('.svc-prep-editor [data-service-song-index="1"]')
                stable_input = field.evaluate("e=>{const r=e.getBoundingClientRect(),row=e.closest('.svc-edit-item').getBoundingClientRect(),s=getComputedStyle(e);return {x:r.x,y:r.y,width:r.width,height:r.height,radius:s.borderRadius,rowHeight:row.height}}")
                field.fill('엡 5:19')
                page.wait_for_function("document.querySelectorAll('.svc-prep-editor [data-service-song-index=\"1\"]').length===2")
                suggested_input = field.evaluate("e=>{const r=e.getBoundingClientRect(),row=e.closest('.svc-edit-item').getBoundingClientRect(),s=getComputedStyle(e);return {x:r.x,y:r.y,width:r.width,height:r.height,radius:s.borderRadius,rowHeight:row.height}}")
                assert suggested_input == stable_input, (stable_input, suggested_input)
                assert field.evaluate('(e)=>e===document.activeElement')
                assert page.evaluate("beforeItems===JSON.stringify(getServiceItems('picker-test')) && beforePresenter===JSON.stringify(state.presenter)")
                field.fill('마 22:38')
                page.wait_for_function("document.querySelector('[data-service-song-select=range]')!==null")
                assert buttons.count()==1
                field.fill('엡 5:19')
                page.wait_for_function("document.querySelectorAll('.svc-prep-editor [data-service-song-index=\"1\"]').length===2")
                page.evaluate("window.pickEditor=document.querySelector('.svc-prep-editor');window.otherPick=pickEditor.querySelector('[data-service-item-index=\"2\"]');window.firstForm=pickEditor.querySelector('.svc-group--praise .svc-group-head .svc-form-hint')")
                page.evaluate("""() => {
                  const select=selectServiceSongForItem;
                  selectServiceSongForItem=(...args)=>{
                    const project=projectWorshipServiceItemsFromTemplate;
                    window.pickProjections=0;
                    projectWorshipServiceItemsFromTemplate=(...inputs)=>{pickProjections++;return project(...inputs)};
                    try{return select(...args)}
                    finally{projectWorshipServiceItemsFromTemplate=project;selectServiceSongForItem=select}
                  };
                }""")
                page.locator('[data-service-song-select="eph18"]').click()
                assert page.evaluate("window.pickProjections")==1, "only the changed song should require projection during the click"
                assert page.evaluate("pickEditor.isConnected && otherPick.isConnected && !firstForm.isConnected && !!pickEditor.querySelector('.svc-group--praise .svc-group-head .svc-form-hint')")
                assert page.evaluate("getServiceItems('picker-test')[1].song_id==='eph18' && savedSelections.includes('eph18')")
                # Replacing a linked song must search the new draft, not show its old linkage.
                field.fill('존재하지않는곡')
                page.wait_for_function("document.querySelector('.svc-edit-title-wrap .svc-song-picker-warning')?.textContent==='검색 결과 없음'")
                assert buttons.count()==0
                field.fill('')
                page.wait_for_function("!document.querySelector('.svc-edit-title-wrap .svc-song-picker-warning')")
                assert buttons.count()==0
                page.evaluate("""() => {
                  songCatalogLoaded=false;window.catalogCalls=0;
                  loadSongs=()=>{catalogCalls++;return new Promise(resolve=>{
                    window.finishCatalog=()=>{songCatalogLoaded=true;resolve();};
                  });};
                }""")
                field.fill('엡 5:19')
                page.wait_for_function("typeof window.finishCatalog==='function'")
                field.fill('마 22:38')
                page.evaluate('finishCatalog()')
                page.wait_for_function("document.querySelector('[data-service-song-select=range]')!==null")
                assert buttons.count()==1 and page.evaluate('catalogCalls===1')
                page.evaluate('savedSelections.length=0')
                page.locator('[data-service-song-select="range"]').click()
                assert page.evaluate("savedSelections.length===1 && savedSelections[0]==='range'"), 'Candidate click saved twice'

                page.evaluate("""async()=>{
                  const sid='picker-test',service=state.services.find(s=>s.id===sid),item=getServiceItems(sid)[1];
                  const attempt=done=>recentSongSelectionSave.set(service,{itemId:item.id,songId:item.song_id,done});
                  state.dirtyServiceElementIds.delete(sid);state.dirtyServiceStructureIds.delete(sid);
                  let confirm;
                  attempt(new Promise(resolve=>{confirm=resolve}));
                  const joined=consumeSongSelectionSave(sid,1);confirm(true);
                  if(!await joined || await consumeSongSelectionSave(sid,1))throw Error('duplicate save receipt');
                  attempt(Promise.resolve(false));
                  if(await consumeSongSelectionSave(sid,1))throw Error('failed save suppressed retry');
                  markServiceElementDirty(sid,item);attempt(Promise.resolve(true));
                  if(await consumeSongSelectionSave(sid,1))throw Error('new edit suppressed');
                }""")
                print(engine, 'PASS stable input geometry, multiple results, range, focus, draft/output isolation, click selection, linked replacement, empty search and cold-load latest query')
            finally:
                browser.close()
finally:
    server.shutdown()
