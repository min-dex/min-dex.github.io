import os
from smoke_app import launch_chromium, start_local_app_server, sync_playwright


def main():
    remote=os.environ.get('MINDEX_SETLIST_URL','').rstrip('/')
    server, url = (None,remote+'/') if remote else start_local_app_server()
    try:
        with sync_playwright() as p:
            browser = p.webkit.launch() if os.environ.get('MINDEX_ENGINE')=='webkit' else launch_chromium(p)
            try:
                page = browser.new_page(viewport={"width": 1280, "height": 720})
                page.route('**/*supabase*/**', lambda r: r.abort())
                page.goto(url, wait_until='domcontentloaded')
                page.wait_for_function("typeof rememberSetlistArchiveHistory === 'function' && !document.body.classList.contains('ui-booting')")
                page.evaluate('''() => {
                  state.client=null; state.connectionError=''; state.module='home';
                  state.serviceTypes=[{id:'sunday-main',name:'주일예배',sort_order:1}];
                  state.services=[{id:'fixture',type_id:'sunday-main',service_date:'2026-07-19'}];
                  state.selectedServiceId=null; state.selectedServiceTypeId=SERVICE_SETLIST_ARCHIVE_PANEL_ID;
                  state.search='fixture-song'; refs.searchInput.value=state.search;
                  state.worshipSetlistArchiveView='date'; state.worshipSetlistArchiveYear='2026'; state.worshipSetlistArchiveMonth='07';
                  state.worshipSetlistSongCatalog={status:'loaded',index:MindexSetlistLinks.buildIndex([])};
                  const sources=Array.from({length:28},(_,i)=>({id:'s'+i,service_date:'2026-07-'+String(i+1).padStart(2,'0'),service_type_id:'sun_3rd',source_kind:'worship'}));
                  state.worshipSetlistArchive={loaded:true,loading:false,error:'',sources,
                    candidates:sources.map(s=>({id:'c'+s.id,import_source_id:s.id,candidate_level:'element',suggested_type:'praise',raw_label:'찬양 1',raw_title:'fixture-song'})),live:{services:[],sections:[],elements:[]}};
                  serviceNavigationBlocked=()=>false; confirmDiscardServiceChanges=()=>true;
                  markWorshipServiceExplicitlyRequested=()=>{}; loadServiceItems=async()=>{};
                  const original=renderCurrentServiceModuleDetail;
                  renderCurrentServiceModuleDetail=()=>state.selectedServiceId ? (refs.detailPane.innerHTML='<h2>예배 fixture</h2>') : original();
                  render(); syncBrowserHistory({replace:true});
                }''')
                page.locator('[data-operations-nav]').click()
                page.locator('#songList [data-home-module="setlists"]').click()
                page.wait_for_function("state.module==='setlists' && !!document.querySelector('.svc-setlist-entry')")
                assert page.locator('[data-operations-nav]').get_attribute('aria-current')=='page'
                assert page.locator('#songList [data-home-module="setlists"]').get_attribute('aria-current')=='page'
                assert page.evaluate('currentPageTabTitle()')=='찬양 콘티'
                page.locator('#searchInput').fill('fixture')
                # The search input updates state immediately and redraws on a debounce.
                # Finish that user-triggered redraw before starting the background-refresh case.
                page.wait_for_function("state.search==='fixture' && !state.searchCache.renderTimer && !isGlobalSearchActive()")
                assert page.locator('.svc-setlist-entry').count()==28
                page.screenshot(path='/tmp/mindex-setlists-operations-'+os.environ.get('MINDEX_ENGINE','chromium')+'.png')
                print('PASS Operations entry, active navigation, route title and scoped archive search')
                page.locator('[data-setlist-period="year"]').select_option('2027')
                assert page.locator('.service-no-results').inner_text() == '2027년 7월에 표시할 찬양 콘티가 없습니다.'
                assert page.locator('.svc-setlist-entry').count()==0
                page.locator('[data-service-setlist-view="service"]').click()
                assert page.locator('[data-setlist-period="year"]').input_value()=='2027'
                assert page.locator('.svc-setlist-entry').count()==0
                page.locator('[data-setlist-period="year"]').select_option('2028')
                assert '2028년' in page.locator('.service-no-results').inner_text()
                page.locator('[data-setlist-period="year"]').select_option('2026')
                assert page.locator('.svc-setlist-entry').count()==28
                print('PASS native year selection in both views, future empty state and no fabricated records')
                leader = page.locator('[data-setlist-leader-input]').first
                leader.click()
                leader.fill('입력 중')
                leader.press('ArrowLeft')
                page.evaluate("""() => {
                  const input=document.activeElement, cursor=input.selectionStart;
                  state.worshipSetlistArchive.error='fixture refresh';
                  renderServiceSetlistArchiveDetail({background:true});
                  if(document.activeElement!==input || input.selectionStart!==cursor || input.value!=='입력 중')
                    throw Error('background archive refresh interrupted the leader edit');
                }""")
                page.evaluate("""() => {
                  saveWorshipSetlistLeader=async id=>{ window.savedLeaderFixture=worshipSetlistLeaderDrafts.get(id)?.value; };
                }""")
                page.locator('#searchInput').focus()
                page.get_by_text('fixture refresh', exact=True).wait_for()
                assert page.evaluate('window.savedLeaderFixture') == '입력 중'
                assert leader.input_value() == '입력 중'
                page.evaluate("""() => {
                  state.worshipSetlistArchive.error='';
                  worshipSetlistLeaderDrafts.clear();
                  renderServiceSetlistArchiveDetail();
                }""")
                print('PASS background archive refresh preserves leader focus, cursor, draft and blur save')

                for view in ('date', 'service'):
                    expected = page.evaluate('''view => {
                      state.worshipSetlistArchiveView=view; renderServiceSetlistArchiveDetail();
                      refs.detailPane.scrollTop=500;
                      const top=refs.detailPane.scrollTop;
                      if(top<100) throw Error('fixture not scrollable');
                      selectService('fixture');
                      // Change state while away, to prove that Back uses the saved entry.
                      state.worshipSetlistArchiveView=view==='date'?'service':'date';
                      state.worshipSetlistArchiveMonth='09';state.worshipSetlistArchiveYear='2027';
                      return top;
                    }''', view)
                    page.wait_for_function("state.module==='presenter'")
                    assert page.locator('[data-service-setlist-archive]').count()==0
                    page.go_back()
                    page.wait_for_function("!state.applyingBrowserHistory && !state.selectedServiceId && !!document.querySelector('.svc-setlist-entry')")
                    page.wait_for_function("top => Math.abs(document.getElementById('detailPane').scrollTop-top)<2", arg=expected)
                    # An early match can precede rail reflow and scroll anchoring.
                    page.evaluate("""async () => {
                      await Promise.allSettled(document.body.getAnimations().map(a => a.finished));
                      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    }""")
                    assert abs(page.evaluate('refs.detailPane.scrollTop') - expected) < 2

                    assert page.evaluate("state.module")=="setlists"
                    result = page.evaluate("() => ({view:state.worshipSetlistArchiveView,month:state.worshipSetlistArchiveMonth,year:state.worshipSetlistArchiveYear,search:state.search,title:currentPageTabTitle()})")
                    assert result == dict(view=view, month='07', year='2026', search='fixture', title='찬양 콘티'), result
                    print('PASS browser Back restores', result, 'scroll', expected)
                page.evaluate("""async () => {
                  const songs=[{id:'old',title:'문들아 머리 들어라',versions:[],metadata:{}},
                    {id:'kids',title:'문들아 머리 들어라',artist:'히즈쇼',metadata:{artist:'히즈쇼'},versions:[]}];
                  state.songs=songs; songCatalogLoaded=true; clearSearchCaches();
                  if(songListView(songs[1]).title!=='문들아 머리 들어라' || !songListView(songs[1]).meta.includes('히즈쇼')) throw Error('list metadata');
                  const idx=MindexSetlistLinks.buildIndex(songs); state.worshipSetlistSongCatalog.index=idx;
                  const html=renderWorshipSetlistCandidate({raw_label:'찬양 1',raw_title:songs[1].title,suggested_song_id:'kids'});
                  if(!html.includes('svc-setlist-song-detail') || !html.includes('히즈쇼')) throw Error('archive metadata');
                  await openGlobalSongResult('kids');
                }""")
                page.go_back()
                page.wait_for_function("!state.applyingBrowserHistory && isSetlistArchiveView() && !!document.querySelector('.svc-setlist-entry')")
                assert page.evaluate("state.search") == 'fixture'
                print('PASS song link returns in one Back; artist hint renders without changing title')
                page.reload(wait_until='domcontentloaded')
                page.wait_for_function("typeof isSetlistArchiveView==='function' && state.module==='setlists'")
                page.wait_for_function("document.querySelector('[data-operations-nav]')?.getAttribute('aria-current')==='page'")
                assert page.evaluate('currentPageTabTitle()')=='찬양 콘티'
                print('PASS reload restores Operations archive route')
                page.evaluate("""() => {
                  window.typeRows={
                    sun_2nd:{id:'sun_2nd',display_name:'주일예배 [2부]',config:{fixedItems:[],defaultPraiseLeader:'기존 인도자'},updated_at:'r1'},
                    children:{id:'children',display_name:'어린이부 예배',config:{defaultPraiseLeader:'어린이부 인도자'},updated_at:'r1'},
                  };
                  window.typeWrites=[];
                  state.serviceTypes=Object.values(typeRows).map(normalizeWorshipServiceType);
                  state.services=[{id:'existing',type_id:'sunday-second',date:'2026-12-13',praiseLeader:'기존 회차 인도자'}];
                  state.worshipSetlistArchive.loaded=true;
                  state.client={from(table){
                    if(table!=='mindex_worship_service_types') throw Error('Unexpected read or write: '+table);
                    const filters={};let patch;
                    const q={select(){return q},eq(k,v){filters[k]=v;return q},update(v){patch=v;return q},
                      async single(){return {data:structuredClone(typeRows[filters.id])}},
                      async maybeSingle(){
                        const row=typeRows[filters.id];
                        if(filters.updated_at!==row.updated_at)return {data:null};
                        typeWrites.push({id:filters.id,patch:structuredClone(patch)});
                        Object.assign(row,patch,{updated_at:row.updated_at+'+'});
                        return {data:structuredClone(row)};
                      }};
                    return q;
                  }};
                  renderServiceSetlistArchiveDetail();
                }""")
                default_field = page.locator('[data-setlist-default-leader]')
                assert default_field.input_value() == '기존 인도자'
                assert page.evaluate("""() => {
                  const filters=document.querySelector('.svc-setlist-filters');
                  const period=filters.querySelector('.svc-setlist-period').getBoundingClientRect();
                  const editor=filters.querySelector('[data-setlist-default]').getBoundingClientRect();
                  return editor.left>=period.right && Math.abs(editor.right-filters.getBoundingClientRect().right)<2;
                }""")
                default_field.fill('다음 예배 인도자')
                default_field.press('Enter')
                page.wait_for_function("typeWrites.length===1 && defaultServicePraiseLeader('sun_2nd')==='다음 예배 인도자'")
                assert page.evaluate("typeRows.sun_2nd.config.fixedItems.length===0 && state.services[0].praiseLeader==='기존 회차 인도자'")
                page.locator('[data-setlist-default-type]').select_option('children')
                assert default_field.input_value() == '어린이부 인도자'
                page.locator('[data-setlist-default-type]').select_option('sunday-second')
                default_field.fill('확인할 변경')
                page.evaluate("typeRows.sun_2nd.config.defaultPraiseLeader='다른 화면 인도자';typeRows.sun_2nd.updated_at='remote'")
                default_field.press('Enter')
                page.wait_for_function("document.querySelector('[data-setlist-default-status]').textContent.includes('다른 화면 인도자')")
                assert default_field.input_value() == '확인할 변경' and page.evaluate('typeWrites.length') == 1
                default_field.press('Enter')
                page.wait_for_function("typeWrites.length===2 && defaultServicePraiseLeader('sun_2nd')==='확인할 변경'")
                default_field.fill('')
                page.locator('[data-setlist-period=year]').focus()
                page.wait_for_function("typeWrites.length===3 && defaultServicePraiseLeader('sun_2nd')===''")
                page.set_viewport_size({'width': 640, 'height': 720})
                assert default_field.is_visible() and page.evaluate("""() => {
                  const filters=document.querySelector('.svc-setlist-filters');
                  return filters.scrollWidth<=filters.clientWidth+1;
                }""")
                assert page.evaluate("""async () => {
                  const created=[];
                  requireClient=()=>true;
                  insertWorshipServicesWithCalendarAssignees=async rows=>{created.push(...rows);return rows;};
                  renderServiceList=()=>{};
                  renderCurrentServiceModuleDetail=()=>{};
                  startNewServiceForm('children');
                  if(state.newServiceForm.leader!=='어린이부 인도자')return false;
                  state.newServiceForm.date='2026-12-20';
                  await createService();
                  startNewServiceForm('children');
                  Object.assign(state.newServiceForm,{date:'2026-12-27',leader:'',leaderEdited:true});
                  await createService();
                  return created.length===2 && created[0].praise_leader==='어린이부 인도자' && created[1].praise_leader==='';
                }""")
                print('PASS per-type creation default, Enter/blur save, clear, CAS conflict, existing leader and responsive layout')
            finally:
                browser.close()
    finally:
        if server: server.shutdown()


if __name__ == '__main__':
    main()
