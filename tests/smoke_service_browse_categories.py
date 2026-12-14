from smoke_app import launch_chromium,start_local_app_server,sync_playwright
from urllib.parse import urlsplit
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=browser.new_page(viewport={'width':1280,'height':900})
   page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
   page.goto(url+'?mindexSmokeRaw=1')
   page.wait_for_function("typeof renderServiceList==='function' && !document.body.classList.contains('ui-booting')")
   print(engine,page.evaluate("""()=>{
    const check=(v,m)=>{if(!v)throw Error(m)};
    state.client={};state.connectionError='';state.serviceError='';state.module='service';state.search='';
    const types=['sunday-first','children','nursery','young-adult','youth','special','custom-kind'];
    state.serviceTypes=types.map((id,i)=>({id,name:SERVICE_TYPE_DISPLAY_NAMES[id]||id,sort_order:i+1}));
    state.services=types.map((type_id,i)=>({id:'fixture-'+i,type_id,date:'2026-10-23',title:'Fixture '+i}));
    state.selectedServiceId=null;state.selectedServiceTypeId=SERVICE_LIST_PANEL_ID;
    confirmDiscardServiceChanges=()=>true;syncBrowserHistory=()=>{};
    for(const category of SERVICE_BROWSE_CATEGORIES){
      openServiceListPanel(category.key);
      check(state.serviceFilter===category.key,'navigation filter');
      renderServiceList();renderServiceListDetail();
      const buttons=[...refs.songList.querySelectorAll('[data-service-list]')];
      check(buttons.length===3,'three sidebar categories');
      check(buttons.map(b=>b.querySelector('span').textContent).join('|')==='공예배|부서 예배|기타 예배','labels');
      check(buttons.filter(b=>b.classList.contains('active')).length===1,'active category');
      const shown=[...refs.detailPane.querySelectorAll('[data-select-service-type]')].map(b=>b.dataset.selectServiceType);
      const expected=types.filter(id=>serviceBrowseGroup(id)===category.key);
      check(JSON.stringify(shown.sort())===JSON.stringify(expected.sort()),'category membership '+category.key+JSON.stringify(shown));
      check(refs.detailPane.querySelector('h3').textContent===category.label,'heading');
    }
    const canonical=['nursery','children','youth','young-adult'];
    const before=JSON.stringify(state.serviceTypes);
    openServiceListPanel('ministry');renderServiceListDetail();
    check(JSON.stringify([...refs.detailPane.querySelectorAll('[data-select-service-type]')].map(b=>b.dataset.selectServiceType))===JSON.stringify(canonical),'department columns');
    check(JSON.stringify([...canonical].reverse().sort((a,b)=>serviceTypeSortOrder(a)-serviceTypeSortOrder(b)))===JSON.stringify(canonical),'shared choice/settings rank');
    check(serviceTypeSortOrder('kindergarten')===serviceTypeSortOrder('nursery'),'type alias order');
    const scheduled=state.services.map(s=>({...s}));
    for(const direction of ['asc','desc'])check(JSON.stringify(sortServicesByDate(scheduled,direction).filter(s=>canonical.includes(s.type_id)).map(s=>s.type_id))===JSON.stringify(canonical),'home/sidebar/date order');
    check(JSON.stringify(canonical.slice().reverse().sort((a,b)=>worshipSetlistArchiveTypeOrder(a)-worshipSetlistArchiveTypeOrder(b)))===JSON.stringify(canonical),'archive order');
    check(JSON.stringify(state.serviceTypes)===before,'stored type order untouched');
    const previous=state.serviceFilter;confirmDiscardServiceChanges=()=>false;openServiceListPanel('public');
    check(state.serviceFilter===previous,'draft guard');
    const target=state.services[0], date=target.date;
    state.calendarData=[{date:' '+date,note:'첫 행사'},{date,note:'두번째 행사'}];
    state.search='첫 행사';
    check(getFilteredServices().length===scheduled.length,'shared calendar lookup');
    state.search='두번째 행사';
    check(!getFilteredServices().length,'first row wins for repeated date');
    state.calendarData[0].note='두번째 행사';
    check(getFilteredServices().length===scheduled.length,'same-size calendar edit');
    const fixed={label:'공통',raw_title:'이전 제목'};
    state.serviceTypes[0].fixed_items=[fixed];
    state.serviceItems[target.id]=[{label:'주간',raw_title:'주간곡'}];
    state.search='주간곡 공통 이전 제목';
    check(getFilteredServices()[0]===target,'cross-item title search');
    fixed.raw_title='변경 제목';
    check(!getFilteredServices().length,'stale fixed title');
    state.search='변경 제목';
    check(getFilteredServices()[0]===target,'updated fixed title');
    target.date_end='2026-10-26';
    state.search='10/26';
    check(getFilteredServices().length===1&&getFilteredServices()[0]===target,'range label leaked to same-day services');
    state.search='';
    const period=worshipServicePeriod; let reads=0;
    try {
      worshipServicePeriod=(...args)=>{reads++;return period(...args)};
      sortServicesByDate(scheduled);
      check(reads===scheduled.length,'period recomputed by sort comparator');
    } finally {worshipServicePeriod=period}
    return 'PASS three category navigation, counts/active labels, unknown types and draft guard';
   }"""))
   page.screenshot(path='/tmp/mindex-department-order-'+engine+'.png',full_page=True)
   browser.close()
finally:server.shutdown()
