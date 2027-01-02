"""Offline checks using synthetic plans, including a connected song pair."""
from smoke_all_generation_defaults import start_local_app_server, launch_chromium, sync_playwright, urlsplit

SCRIPT = r"""()=>{
 const check=(ok,m)=>{if(!ok)throw Error(m)};
 const service={id:'p',type_id:'sunday-main',date:'2027-01-10'};
 state.calendarData=[];state.calendarLoaded=false;state.services=[service];
 state.annualPlans={2027:{closing:{url:'https://example.org/2027.png'}}};
 const closing=publicWorshipClosingImageElement();
 check(worshipTemplateElementAsset(closing,'마무리',service).name==='2027 폐회 이미지','annual closing');
 check(worshipTemplateElementAsset(closing,'마무리',{date:'2026-12-27'}).name==='2026 폐회 이미지','historical closing');
 check(publicClosingAssetForService(service,{url:'custom.png'}).url==='custom.png','custom closing');
 const originalClosing={label:'마무리',raw_title:'2026 표어 이미지',memo:serializeServiceItemMemo({elementType:'image',asset:closing.asset})};
 const updatedClosing=projectAnnualClosingItem(originalClosing,service);
 check(updatedClosing.raw_title==='2027 폐회 이미지'&&originalClosing.raw_title==='2026 표어 이미지','loaded title');
 state.annualPlans[2027].closing.url='https://example.org/revised.png';
 check(parseServiceItemMemo(projectAnnualClosingItem(updatedClosing,service).memo).asset.url.endsWith('revised.png'),'updated setting');
 check(publicClosingAssetForService(service,{url:'manual.png',annualClosingUrl:'old.png'}).url==='manual.png','manual replace');
 state.serviceTypes=[normalizeWorshipServiceType({id:'sun_3rd',config:{annualClosingImagesV1:{2027:'https://example.org/shared.png'}}})];
 check(publicClosingAssetForService(service).url.endsWith('revised.png'),'annual setting first');
 state.annualPlans={};
 check(publicClosingAssetForService(service).url.endsWith('shared.png'),'shared year image');
 check(publicClosingAssetForService({date:'2026-12-27'}).name==='2026 폐회 이미지','no shared override');
 const wedPlan={from:'2027-02-01',firstWeekAlias:'온세대 월삭예배',firstWeekTemplate:'monthly'};
 state.serviceTypes=[normalizeWorshipServiceType({id:'wed',config:{worshipPlansV1:[wedPlan]}}),normalizeWorshipServiceType({id:'monthly',config:{worshipPlansV1:[{from:'2027-01-01',team:'테스트팀'}]}})];
 const wedItems=(date,alias='')=>projectWorshipServiceItemsFromTemplate({id:'wed-check',type_id:'wednesday',date,alias},[]);
 const hasGroup=i=>i._worshipSectionKey==='corporate_prayer';
 for(let month=1;month<12;month++){
   const d=new Date(2027,month,1);
   while(d.getDay()!==3)d.setDate(d.getDate()+1);
   const date=toLocalDateStr(d);
   const items=wedItems(date,wedPlan.firstWeekAlias);
   check(items.filter(hasGroup).map(i=>i.label).join('/')==='공동기도 1·2/기도찬양/공동기도 3·4','monthly groups '+date);
   check(items.filter(is=>is.label.startsWith('공동기도')).flatMap(i=>monthlyCorporatePrayerEntries(i)).every(p=>!p.assignee),'no prior assignees');
   check(items.slice(-7).map(i=>i.label).join('/').endsWith('봉헌찬양/봉헌기도/교회소식/파송찬송/축도/마무리'),'sending '+date+items.map(i=>i.label));
   check(!wedItems(date,'별도 특별예배').some(hasGroup),'explicit alias');
   d.setDate(d.getDate()+7);
   check(!wedItems(toLocalDateStr(d)).some(hasGroup),'second Wednesday');
 }
 check(!wedItems('2027-01-06',wedPlan.firstWeekAlias).some(hasGroup),'January protected');
 const weekday=(type_id,date,alias='')=>projectWorshipServiceItemsFromTemplate({id:'check',type_id,date,alias},[]).map(i=>i.label);
 const priorWed=weekday('wednesday','2026-12-16'),priorFri=weekday('friday','2026-12-18');
 state.serviceTypes.push(normalizeWorshipServiceType({id:'fri',config:{worshipPlansV1:[{from:'2027-01-01',orderTemplate:'wednesday'}]}}));
 state.serviceTypes[0]=normalizeWorshipServiceType({id:'wed',config:{worshipPlansV1:[{...wedPlan,orderTemplate:'friday'}]}});
 const w=weekday('wednesday','2027-02-10'),f=weekday('friday','2027-02-12');
 check(w.join('/')===priorFri.join('/')&&w.includes('자율기도'),'Wednesday '+w+' vs '+priorFri);
 check(f.join('/')===priorWed.join('/')&&f.includes('마무리'),'Friday '+f+' vs '+priorWed);
 check(weekday('wednesday','2027-02-03').includes('공동기도 3·4'),'monthly takes precedence');
 check(weekday('friday','2027-02-12','구역연합예배').includes('자율기도'),'district separate');
 const slot={section:'praise',label:'입례찬양',songs:[{title:'첫 번째 테스트곡',form:'V-C-V-C'},{title:'두 번째 테스트곡',form:'C-C'}]};
 const plan={from:'2027-01-03',until:'2027-12-26',hours:{start:'09:15',end:'10:15'},
  ministers:{sermon:'테스트 목사'},team:'테스트 팀',slots:[slot],skip:['2027-01-10']};
 const type=normalizeWorshipServiceType({id:'sun_3rd',display_name:'테스트',config:{worshipPlansV1:[plan]}});
 state.serviceTypes=[type];
 const get=date=>worshipPlanFor(type.id,{...service,date});
 check(get('2027-01-03')===plan&&get('2027-12-26')===plan&&!get('2027-01-02')&&!get('2027-12-27'),'effective dates');
 check(!worshipPlanFor(type.id,{...service,alias:'온세대 찬양예배'}),'variant leak');
 for (const bad of [[plan,plan],[{...plan,from:'2027-02-30'}],[{...plan,order:['a','a']}],[{...plan,hours:{start:'24:10',end:'25:15'}}],
     [{...plan,slots:[{...slot,songs:[null]}]}],[{...plan,slots:[{...slot,asset:'../private'}]}]])check(!parseWorshipPlans(bad).length,'invalid accepted');
 check(worshipServiceTimeRange(service).start==='09:15','hours');
 check(worshipServiceTimeRange({...service,start_time:'12:10'}).start==='12:10','explicit time');
 check(!worshipPlanAllowsTarget({typeId:type.id,date:service.date}),'skip');
 check(worshipPlanAllowsTarget({typeId:type.id,date:'2027-01-17'}),'unrelated schedule');
 check(defaultServiceSermonLeader(type.id,service)==='테스트 목사','minister');
 check(serviceDefaultMainPraiseTeamName(service)==='테스트 팀','team');
 const steps=[{label:'a'},{label:'b'}];
 check(applyWorshipPlan(steps,{order:['b','a']})[0].label==='b','ordering');
 check(applyWorshipPlan(steps,{order:['b','c']})[0].label==='a','unknown order');
 state.songs=slot.songs.map(({title},i)=>({title,id:'song'+i,versions:[{id:'v'+i,_worshipVersionPersisted:true,forms:[]}]}));
 const project=items=>projectWorshipServiceItemsFromTemplate(service,items);
 const entrance=items=>items.filter(i=>i.label.startsWith('입례찬양'));
 const original=JSON.stringify(plan);
 const catalog=state.songs;
 state.songs=[];
 const cold=project([]);
 check(entrance(cold).every(i=>!i.song_id),'cold fixture');
 state.songs=catalog;
 const first=project([]);
 const pair=entrance(first);
 const match=rows=>{
   check(rows.map(i=>i.song_id).join('/')==='song0/song1','linked songs '+JSON.stringify(rows.map(i=>[i.label,i.song_id,i.raw_title,i._worshipSlotKey])));
   check(rows.map(i=>serviceItemFormHint(i)).join('/')==='V-C-V-C/C-C','forms');
   check(rows.map(i=>serviceItemConnectedPraiseRole(i)).join('/')==='primary/secondary','roles');
   check(rows.every(i=>serviceItemConnectedPraise(i).itemIds.join('/')===rows.map(r=>r.id).join('/')),'group identity');
 };
 const display=serviceSidebarChildItemDisplayParts(pair[0],service);
 check(display.meta==='입례찬양'&&display.title===slot.songs.map(x=>x.title).join(' + '),'medley label '+JSON.stringify(display));
 check(serviceItemConnectedPraiseOrderTitle({label:'찬양 3'},{itemIds:['a','b']})==='찬양 3–4','number range');
 const oldPair={...serviceItemConnectedPraise(pair[0])};
 delete oldPair.orderTitle;
 check(serviceItemConnectedPraiseOrderTitle(pair[0],oldPair)==='입례찬양','missing order label');
 check(serviceItemConnectedPraiseOrderTitle(pair[0],{...oldPair,orderTitle:oldPair.title})==='입례찬양','duplicate song label');
 check(connectedPraiseSubgroupRangeLabel(oldPair,pair[0])==='입례찬양','board label');
 match(pair);match(entrance(project(first)));match(entrance(project(cold)));
 const custom={...pair[0],song_id:'custom',version_id:'custom-v',memo:serializeServiceItemMemo({formHint:'B-C',elementType:'praise'}),_worshipElementTemplateModified:true};
 const kept=entrance(project([custom]));
 check(kept.length===1&&kept[0].song_id==='custom'&&kept[0].version_id==='custom-v'&&serviceItemFormHint(kept[0])==='B-C','manual edit');
 check(!entrance(projectWorshipServiceItemsFromTemplate({...service,alias:'온세대 찬양예배'},[])).length,'all generations');
 check(!entrance(projectWorshipServiceItemsFromTemplate({...service,alias:"온세대 찬양예배"},first)).length,"secondary leaked to all generations");
 check(JSON.stringify(plan)===original,'mutated rule');
 const host=document.createElement('div');host.innerHTML=renderServerWorshipPlans([type]);
 check(host.querySelector('summary').textContent.includes('2027-01-03')&&host.textContent.includes('두 번째 테스트곡 C-C'),'inventory');
 const keys=serviceOrderTemplate(type.id,{service}).map(worshipPlanSection);
 const order=['ready','creed',...keys.filter(k=>!['ready','creed'].includes(k))];
 const call={...plan,order,slots:[slot,{section:'creed',label:'사도신경',sectionTitle:'예배의 부름'}]};
 state.serviceTypes=[normalizeWorshipServiceType({id:'sun_3rd',config:{worshipPlansV1:[call]}})];
 const moved=project([]);
 const sections=[...new Set(moved.map(i=>i._worshipSectionKey))];
 check(sections.indexOf('creed')<sections.indexOf('praise')&&sections.includes('creed'),'call order '+sections);
 const creeds=moved.filter(i=>i._worshipSectionKey==='creed');
 check(creeds.length===1&&creeds[0].label==='사도신경','creed item');
 check(creeds[0]._worshipSectionTitle==='예배의 부름','section '+creeds[0]._worshipSectionTitle);
 check(serviceSourceSectionTitle(creeds[0])==='예배의 부름','display');
 check(parseServiceItemMemo(creeds[0].memo).introSlide.title==='예배의 부름','intro');
 check(!projectWorshipServiceItemsFromTemplate({...service,alias:'온세대 찬양예배'},[]).some(i=>i._worshipSectionKey==='creed'),'all variant');
 match(entrance(moved));
 return 'PASS dates, variants, invalid plans, order, schedule, roles, linked forms, authored input and inventory';
}"""

def main():
    server,url=start_local_app_server()
    try:
        with sync_playwright() as p:
            for engine in ('chromium','webkit'):
                browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
                page=browser.new_page()
                page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).hostname in ('127.0.0.1','localhost') else r.abort())
                page.goto(url)
                page.wait_for_function("typeof state!=='undefined'&&typeof worshipPlanFor==='function'")
                print(engine,page.evaluate(SCRIPT),flush=True)
                browser.close()
    finally:
        server.shutdown()

if __name__=='__main__':
    main()
