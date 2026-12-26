from smoke_app import launch_chromium, start_local_app_server, sync_playwright

server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine in ('chrome', 'webkit'):
            browser = launch_chromium(p) if engine == 'chrome' else p.webkit.launch()
            page = browser.new_page()
            page.route('**/*supabase*/**', lambda route: route.abort())
            page.goto(url, wait_until='domcontentloaded')
            page.wait_for_function("typeof renderPresenterSectionEditorItem === 'function'")
            print(engine, page.evaluate('''() => {
              const check=(v,m)=>{if(!v)throw Error(m)};
              const service={id:'label-fixture',type_id:'friday',date:'2026-09-18'};
              state.services=[service];state.selectedServiceId=service.id;
              const act={id:'act',label:'공연 1',assignee:'테스트 팀',raw_title:'테스트 곡',
                _worshipSectionKey:'special_song',_worshipSectionId:'stage',_worshipSectionTitle:'공연',
                _worshipSectionTemplateModified:true,
                memo:serializeServiceItemMemo({elementType:'praise',inputMode:'manual_praise',slides:['테스트 한 줄','[간주]']})};
              const section=presenterSectionForServiceItem(act,0,act.raw_title,null,null);
              const group=groupServiceSidebarOutlineItems([act])[0];
              const custom={...act,_worshipSectionKey:'source-stage'};
              const slides=buildPresenterCustomSlides(custom,{sectionKey:'source-stage'},0);
              const hidden={...act,memo:serializeServiceItemMemo({elementType:'image',inputMode:'asset',templateSuppressed:true})};
              const problems=[];
              if(serviceSidebarSectionTitle(group,act)!=='공연'||serviceSourceSectionTitle(act)!=='공연'||
                 createPresenterSlideGroup(section,0).title!=='공연') problems.push('section title');
              if(!slides.some(s=>s.type==='lyrics'&&s.layout==='lower_bar_text')||!slides.some(s=>s.type==='blank')) problems.push('manual lyrics');
              if(serviceSourceItemIsUserDiscretionary(hidden,service)) problems.push('suppressed image');
              check(!problems.length,problems.join(', '));
              check(serviceSourceSectionTitle({...act,_worshipSectionTemplateModified:false})==='특별찬양','canonical fallback');
              const sequence=buildPresenterSlidesForServiceItem(act,service,0);
              check(sequence[0].assignee===act.assignee&&sequence[1].type==='song-title','special song introduction');
              check(buildPresenterCustomSlides({...custom,memo:serializeServiceItemMemo({elementType:'body',slides:['본문']})},{},0)[0].layout==='center_text','body layout');
              const items=[{id:'prayer-song',service_id:service.id,label:'기도찬양 1',_origIndex:0,_worshipSectionKey:'prayer',memo:''}];
              state.serviceItems[service.id]=items;
              const hierarchySections=[{key:'prayer',elements:[{label:'기도찬양 1'},{label:'기도찬양 2'}]}];
              serviceTemplateHierarchyIndex=()=>({
                sections:hierarchySections,
                elementBySectionAndLabel:new Map(),elementByLabel:new Map(),
                sectionByKey:new Map(hierarchySections.map(section=>[section.key,section])),sectionByLabel:new Map(),
              });
              getServiceItems=()=>items;
              const context={service,sectionItems:items};
              const mount=document.createElement('div');
              const before=JSON.stringify(items);
              mount.innerHTML=renderPresenterSectionEditorItem(items[0],0,context);
              const field=mount.querySelector('[data-service-item-field="label"]');
              check(field.value==='기도찬양','single ordinal leaked');
              updateServiceItemField(field,{deferPresenterRefresh:true});
              check(JSON.stringify(items)===before,'untouched display mutated source');
              items.push({...items[0],id:'prayer-song-2',label:'기도찬양 2',_origIndex:1});
              mount.innerHTML=items.map((item,i)=>renderPresenterSectionEditorItem(item,i,context)).join('');
              check([...mount.querySelectorAll('[data-service-item-field="label"]')].map(f=>f.value).join('|')==='기도찬양 1|기도찬양 2','peer numbering mismatch');
              items[0].label='기념 2026';
              mount.innerHTML=renderPresenterSectionEditorItem(items[0],0,context);
              check(mount.querySelector('[data-service-item-field="label"]').value==='기념 2026','custom number removed');
              const waiting={id:'waiting',service_id:service.id,label:'대기 화면',raw_title:'2026 다니엘기도회 대기 화면',memo:''};
              items.push(waiting);
              const draw=(id)=> {
                const slide={id,elementId:id,type:'ready',title:'준비'};
                mount.innerHTML=renderPresenterBoardSubgroup({id,label:'대기 화면',title:'준비',slides:[{slide,slideIndex:0}]},-1,service.id,{showHead:true,slides:[]});
                return mount.querySelector('.svc-board-subgroup-head strong')?.textContent || '';
              };
              const waitingBefore=JSON.stringify(waiting);
              check(draw(waiting.id)===serviceItemSummaryDisplayParts(waiting,service).title && draw(waiting.id)===waiting.raw_title,'saved waiting title differs from outline');
              check(JSON.stringify(waiting)===waitingBefore,'waiting display mutated source');
              check(draw('generated-ready')==='', 'generated preparation leaked a title');
              waiting.raw_title=waiting.label;
              check(draw(waiting.id)==='', 'waiting title repeated its label');
              const creed={
                id:'creed-item',service_id:service.id,label:'사도신경',raw_title:'신앙고백',
                _worshipSectionKey:'creed',memo:JSON.stringify({elementType:'body',introSlide:{title:'신앙고백',body:'사도신경'}})
              };
              items.push(creed);
              const creedSlide={id:'creed-slide',elementId:creed.id,type:'title-content',title:'신앙고백',text:'신앙고백\\n사도신경'};
              mount.innerHTML=renderPresenterBoardSubgroup({id:creed.id,label:'사도신경',title:'신앙고백',slides:[{slide:creedSlide,slideIndex:0}]},-1,service.id,{showHead:true,slides:[]});
              check(mount.querySelector('.svc-board-subgroup-head span')?.textContent.trim()==='사도신경','creed element label missing');
              check(!mount.querySelector('.svc-board-subgroup-head strong'),'parent section title repeated in child row');
              check(creedSlide.title==='신앙고백' && creedSlide.text==='신앙고백\\n사도신경','output slide changed while simplifying controller');
              check(creed.raw_title==='신앙고백','saved creed title changed');
              creed.raw_title='사용자 지정 고백';
              mount.innerHTML=renderPresenterBoardSubgroup({id:creed.id,label:'사도신경',title:creed.raw_title,slides:[{slide:creedSlide,slideIndex:0}]},-1,service.id,{showHead:true,slides:[]});
              check(mount.querySelector('.svc-board-subgroup-head strong')?.textContent.trim()==='사용자 지정 고백','custom child title hidden');
              return 'PASS ordinal labels, hierarchy deduplication, custom titles and no-op source preservation';
            }'''), flush=True)
            browser.close()
finally:
    server.shutdown()
