"""Upcoming shortcut naming/layout; synthetic data, no operational side effects."""
import os
from pathlib import Path
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from smoke_app import start_local_app_server,sync_playwright,launch_chromium
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ('chromium','webkit'):
   b=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   page=b.new_page();page.route('**/*supabase*/**',lambda r:r.abort())
   page.route('**/app.runtime.js*',lambda r:r.fulfill(path=str(Path(__file__).resolve().parents[1]/'app.js'),content_type='text/javascript'))
   page.goto(url+'?mindexSmokeRaw=1');page.wait_for_function('typeof serviceNavigationDetails === "function" && typeof state !== "undefined" && !document.body.classList.contains("ui-booting")')
   page.evaluate('''()=>{
    state.serviceTypes=[{id:'young-adult',name:'청년부 예배'},{id:'wednesday',name:'수요예배'},{id:'sunday-main',name:'주일예배 [3부]'}];
    window.rows=[{id:'a',date:'2026-11-01',type_id:'young-adult',alias:'청년부 야외예배',_worshipSourceRef:{no_gathering:true}},{id:'b',date:'2026-11-01',type_id:'sunday-main',alias:'온세대 찬양예배'},{id:'c',date:'2026-11-04',type_id:'wednesday',alias:'다니엘기도회'},{id:'d',date:'2026-11-04',type_id:'wednesday',alias:'수요예배'}];
    const afternoon={date:'2026-11-04',type_id:'sunday-afternoon',alias:'',_worshipSourceRef:{no_gathering:true,no_gathering_reason:'다니엘기도회로 대체'}};
    rows.push({...afternoon,id:'e'}, {...afternoon,id:'f',alias:'특별 모임'}, {...afternoon,id:'g',_worshipSourceRef:{no_gathering:true,no_gathering_reason:'집회 없음'}});
    state.serviceTypes.push({id:'holy-week-dawn',name:'특별새벽기도회'});
    rows.push({id:'dawn',date:'2026-11-04',type_id:'holy_week_dawn',alias:'감사 특별새벽기도회 <야외> & 긴 별명 (모임)'});
    window.before=JSON.stringify(rows);state.services=rows;state.selectedServiceId='b';
    window.expected=['청년부 예배 (야외예배)','주일예배 [3부] (온세대 찬양예배)','수요예배 (다니엘기도회)','수요예배','주일오후예배 (다니엘기도회)','주일오후예배 (특별 모임)','주일오후예배','새벽기도회 (감사 특별새벽기도회 <야외> & 긴 별명 (모임))'];
    // List-only metadata and the subsequently loaded aggregate must keep the same label.
    const raw={id:'loading',service_type_id:'wed',service_date:'2026-11-04',service_alias:'다니엘기도회',source_ref:{no_gathering:true,replacement_service_id:'annual'}};
    const light=normalizeWorshipService({...raw,has_service_document:true});
    const full=normalizeWorshipService({...raw,source_ref:{...raw.source_ref,mindexServiceDocument:{serviceAlias:'오래된 문서 별명'}}});
    const readLabel=service=>{const host=document.createElement('div');host.innerHTML=renderServiceSidebarCard(service,{showDate:false,upcoming:true});return [host.querySelector('.service-sidebar-title').textContent,host.querySelector('button').getAttribute('aria-label')];};
    if(JSON.stringify(readLabel(light))!==JSON.stringify(readLabel(full))||readLabel(full)[0]!=='수요예배 (다니엘기도회)')throw Error('label changed after hydration');
    const christmas={id:'a9208dff-ed16-408d-836f-c43160fa3cbc',date:'2026-12-25',type_id:'special',alias:'성탄예배'};
    const marker={id:'friday',date:christmas.date,type_id:'friday',alias:'성탄예배 대체 · 정규 집회 없음',_worshipSourceRef:{no_gathering:true,replacement_service_id:christmas.id}};
    state.services=[marker,christmas];
    const cards=getHomeSidebarRecentServiceShortcuts(new Date(2026,11,20)).map(readLabel);
    if(cards.length!==1||cards[0][0]!=='성탄예배'||state.services.length!==2)throw Error(JSON.stringify(cards));
    const holiday={id:'new-year',type_id:'monthly',date:'2027-01-01',alias:'신정 · 집회 없음',_worshipSourceRef:{no_gathering:true}};
    const moved={id:'moved',type_id:'monthly',date:'2027-01-08',alias:'온세대 월삭예배'};
    state.services=[moved,holiday];
    const [title,aria]=readLabel(holiday);
    if(title!=='신정 · 집회 없음'||aria.includes('월삭')||aria.split('집회 없음').length!==2)throw Error('holiday marker '+aria);
    for(const shortcuts of [getUpcomingServiceShortcuts,getHomeSidebarRecentServiceShortcuts]){
      for(const [day,want] of [[new Date(2026,11,27,1),'new-year'],[new Date(2027,0,1),'new-year'],[new Date(2027,0,2),'moved']]){
        if(shortcuts(day).map(s=>s.id).join()!==want)throw Error('holiday window '+day);
      }
    }
    if(!readLabel(moved)[0].includes('월삭예배')||state.services.length!==2)throw Error('moved service lost');
    const external={id:'school',date:'2026-11-01',type_id:'external',alias:'학교 채플'};
    const ninth={id:'ninth',date:'2026-11-06',type_id:'friday',title:'금요기도회'};
    const later={id:'later',date:'2026-11-08',type_id:'wednesday'};
    const past={id:'past',date:'2026-10-31',type_id:'wednesday'};
    state.services=[later,ninth,external,past,...rows];
    const date=new Date(2026,10,1,12);
    for(const [shortcuts,count,last] of [[getUpcomingServiceShortcuts,9,'ninth'],[getHomeSidebarRecentServiceShortcuts,9,'ninth']]){
      if(!shortcuts(new Date(2026,10,2)).some(s=>s.id==='later'))throw Error('seventh day missing');
      const list=shortcuts(date);
      if(list.length!==count||list.at(-1).id!==last||list.some(s=>s.id==='school'||s.id==='past'))throw Error('upcoming count, dates or filter');
      const host=document.createElement('div');host.innerHTML=renderServiceSidebarDateGroups(list,{upcoming:true});
      if(host.querySelectorAll('.service-sidebar-card').length!==count||!host.querySelector('[data-service-id="ninth"]'))throw Error('ninth card missing');
    }
    if(!getServicesByType('external').includes(external))throw Error('external missing from service list');
    if(serviceNavigationName(rows[1])!=='온세대 찬양예배')throw Error('other screen naming changed');
    const old=document.createElement('div');old.innerHTML=renderServiceSidebarDateGroups(rows);if(old.querySelector('.is-upcoming')||old.querySelectorAll('.service-sidebar-title')[1].textContent!=='온세대 찬양예배')throw Error('search result layout/name changed');
    document.body.innerHTML='<aside id="fixture" style="width:260px;max-width:100%;padding:15px;box-sizing:border-box">'+renderServiceSidebarDateGroups(rows,{upcoming:true})+'</aside>';
   }''')
   for theme in ('dark','light'):
    page.evaluate('(theme)=>document.body.dataset.theme=theme',theme)
    for width in (390,1440):
     page.set_viewport_size({'width':width,'height':900})
     result=page.evaluate('''()=>{
      const check=(ok,msg)=>{if(!ok)throw Error(msg)},root=document.querySelector('#fixture'),groups=[...root.querySelectorAll('.service-sidebar-date-group')];
      check(groups.length===2,'date duplicated');check(root.scrollWidth<=root.clientWidth,'overflow');
      check(JSON.stringify([...root.querySelectorAll('.service-sidebar-title')].map(n=>n.textContent))===JSON.stringify(expected),'visible labels '+JSON.stringify([...root.querySelectorAll('.service-sidebar-title')].map(n=>n.textContent)));
      for(const group of groups){const [date,stack]=group.children;check(date.getBoundingClientRect().right<=stack.getBoundingClientRect().left,'column collision');for(const node of stack.querySelectorAll('.service-sidebar-title'))check(getComputedStyle(node).textAlign==='right'&&node.scrollWidth<=node.clientWidth+1,'name truncated');}
      const buttons=[...root.querySelectorAll('button')];check(buttons[0].disabled,'absent state lost');buttons[1].focus();check(document.activeElement===buttons[1]&&buttons[1].dataset.serviceId==='b','target/focus');
      const alias=buttons.at(-1).querySelector('small');check(alias && getComputedStyle(alias).display==='block' && parseFloat(getComputedStyle(alias).fontSize)<parseFloat(getComputedStyle(alias.parentElement).fontSize),'secondary line size');
      check(!buttons[3].querySelector('small')&&!alias.children.length,'plain title or escaping');
      check(buttons.at(-1).getAttribute('aria-label').includes(expected.at(-1)), 'accessible label');
      let clicked;root.addEventListener('click',event=>{clicked=event.target.closest('button')?.dataset.serviceId},{once:true});alias.click();check(clicked==='dawn','alias click target');
      const dateKey=upcomingTodayDateKey;let calls=0;
      try {
        upcomingTodayDateKey=now=>{calls++;return dateKey(now)};
        renderServiceSidebarDateGroups(rows,{upcoming:true});
        check(calls===1,'computed Seoul day per group');
        renderServiceSidebarDateGroups(rows);
        check(calls===1,'unneeded date formatting in search');
      } finally {upcomingTodayDateKey=dateKey}
      refreshUpcomingTodayLabels(new Date('2026-10-31T15:00:00Z'));
      check(document.querySelectorAll('[data-upcoming-date="2026-11-01"].is-today').length===1,'Seoul today missing');
      check(document.querySelectorAll('[data-upcoming-date="2026-11-04"].is-today').length===0,'future highlighted');
      refreshUpcomingTodayLabels(new Date('2026-11-03T15:00:00Z'));
      check(document.querySelectorAll('[data-upcoming-date="2026-11-01"].is-today').length===0,'previous today retained');
      check(document.querySelectorAll('[data-upcoming-date="2026-11-04"][aria-current="date"]').length===1,'midnight highlight missing');
      const query=document.querySelectorAll;
      let scans=0;
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      try {
        document.querySelectorAll=function(...args){scans++;return query.apply(this,args)};
        for(let i=0;i<240;i++)check(departmentRefreshBlocked(),'hidden refresh allowed');
        check(scans===0,'hidden refresh scanned the DOM');
      } finally {delete document.hidden;document.querySelectorAll=query}
      check(before===JSON.stringify(rows),'data changed');return {width:innerWidth,groups:groups.length};
     }''')
     print(engine,theme,'PASS',result,flush=True)
     page.screenshot(path=f'/tmp/mindex-upcoming-{engine}-{theme}-{width}.png')
   b.close()
finally:server.shutdown()
