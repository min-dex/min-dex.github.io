from smoke_app import launch_chromium, start_local_app_server, sync_playwright


server, url = start_local_app_server()
try:
    with sync_playwright() as p:
        for engine, launch in (("Chromium", lambda: launch_chromium(p)), ("WebKit", p.webkit.launch)):
            browser = launch()
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.route("**/*supabase*/**", lambda route: route.abort())
            page.goto(url, wait_until="domcontentloaded")
            page.wait_for_function("typeof renderPresenterServiceTextInputs === 'function'")
            value = page.evaluate("""() => {
              const service = { id: 'announcement-sync', type_id: 'sunday-main' };
              const item = {
                id: 'announcement-item', service_id: service.id, label: '광고', raw_title: '첫 줄만 남은 이전 값',
                _worshipSectionKey: 'announcements', memo: serializeServiceItemMemo({ elementType: 'plain_text', slides: [
                  '오늘도 청소년부 예배에 오신 여러분을 환영하고 축복합니다 :)\\n\\n1. 말씀QT생활, 기도생활 같이 해요~\\n2. 친구들을 초청하고 전도해서 같이 예수님 믿어요~^^',
                ] }),
              };
              const memo = parseServiceItemMemo(item.memo);
              const host = document.createElement('div');
              host.innerHTML = renderPresenterServiceTextInputs(item, 0, { service }, memo);
              return host.querySelector('textarea')?.value || '';
            }""")
            assert "첫 줄만 남은 이전 값" not in value, value
            assert "말씀QT생활" in value and "친구들을 초청" in value, value
            assert page.evaluate("""async () => {
              const service = {id:'announcement-assignee',type_id:'youth',date:'2026-12-06'};
              const item = normalizeServiceItem({ id:'announcement-assignee-item',service_id:service.id,label:'광고',
                _worshipSectionKey:'announcements',_worshipSectionTitle:'광고',
                memo:serializeServiceItemMemo({elementType:'body',inputMode:'text',
                  announcementRegions:{news:'주간 소식 원문'}}),
              }, 0);
              state.services=[service];state.serviceItems={[service.id]:[item]};
              state.loadedWorshipServiceIds.add(service.id);state.selectedServiceId=service.id;state.module='presenter';
              const host=document.createElement('div');
              refs.detailPane.append(host);
              host.innerHTML=renderPresenterBoardSubgroup({id:item.id,label:'광고',title:'주간 소식 원문',slides:[]},-1,service.id,{showHead:true});
              const field=host.querySelector('.svc-board-subgroup-control-item > .svc-presenter-input-field > [aria-label="광고 담당"]');
              if(!field || host.querySelectorAll('[data-service-item-field="assignee"]').length!==1) throw Error('담당자 위치');
              const news=host.querySelector('textarea[aria-label="주간 소식"]');
              if(!news?.value.includes('주간 소식 원문') || news.parentElement.querySelector('span')
                || host.querySelector('header .svc-board-subgroup-head strong')) throw Error('광고 본문 제목 중복');
              if(field.value!=='허호범 선생님' || field.placeholder!=='담당' || item.assignee)throw Error('청소년부 담당 기본값');
              field.value='테스트 선생님';
              markServiceInputFeedbackChanged(field);
              if(host.querySelector('[data-service-input-status]').textContent!=='미저장') throw Error('저장 피드백');
              const original=resolveAndSaveCommittedServiceItem;
              let rows;
              resolveAndSaveCommittedServiceItem=async id=>{
                if(id!==service.id)throw Error('시험 예배 범위');
                rows=buildWorshipPersistenceRows(service,getServiceItems(id));
                return true;
              };
              try { if(!await commitServiceItemInputs(service.id,Number(field.dataset.serviceItemIndex)))throw Error('저장 처리'); }
              finally { resolveAndSaveCommittedServiceItem=original; }
              const row=rows.elements.find(row=>row.person==='테스트 선생님');
              if(!row || row.config.announcementRegions?.news!=='주간 소식 원문')throw Error('본문 또는 담당 저장');
              const restored=groupWorshipElements(rows.sections,rows.elements)[service.id].find(x=>x.id===row.id);
              if(restored?.assignee!==row.person) throw Error('재열기');
              const bulletin=MindexBulletin.resolveSource({service:{id:service.id,service_type_id:'youth',service_date:service.date},
                sections:rows.sections,elements:rows.elements,linkedWorship:true});
              const defaults = [
                ['children','2026-12-06','인도자'],
                ['youth','2026-12-06','허호범 선생님'],
                ['young_adult','2026-12-05','박지훈 서기'],
                ['young-adult','2026-12-06','인도자'],
                ['young-adult','2027-01-03','인도자'],
              ];
              for(const [type,date,expected] of defaults){
                const serviceForDefault={...service,type_id:type,date};
                const unassigned={...item,assignee:''};
                const fieldFor=(editable,svc)=>{
                  const container=document.createElement('div');
                  container.innerHTML=renderPresenterServiceTextInputs(editable,0,serviceItemEditorModel(editable,{service:svc}),parseServiceItemMemo(editable.memo));
                  return container.querySelector('[data-service-item-field="assignee"]');
                };
                const input=fieldFor(unassigned,serviceForDefault);
                if(input?.value!==expected || input.placeholder!=='담당' || unassigned.assignee)throw Error('기본값·placeholder 구분 '+type+' '+date);
                if(fieldFor({...unassigned,assignee:'직접 입력'},serviceForDefault)?.value!=='직접 입력')throw Error('직접 입력 우선 '+type);
                if(fieldFor(unassigned,{...serviceForDefault,type_id:'sunday-main'})?.value)throw Error('기본값 없는 예배에 담당을 채움');
                const preview=MindexBulletin.resolveSource({service:{id:service.id,service_type_id:type,service_date:date},
                  sections:rows.sections,elements:[{...row,person:''}],linkedWorship:true});
                if(preview.announcer!==expected)throw Error(type+' '+date+' '+preview.announcer);
              }
              const published=MindexBulletin.resolveSource({service:{id:service.id,service_type_id:'young_adult',service_date:'2026-11-22'},
                sections:rows.sections,elements:[{...row,person:''}],linkedWorship:true});
              const snapshot={serviceId:service.id,date:published.date,weekly:{announcer:'',order:published.order}};
              if(MindexBulletin.applySourceSnapshot(published,snapshot).announcer!=='')throw Error('이전 저장 주보 공란 변경');
              const december={...published,date:'2026-12-13',announcer:'인도자'};
              if(MindexBulletin.applySourceSnapshot(december,{...snapshot,date:december.date,weekly:{...snapshot.weekly,announcer:'발행 담당'}}).announcer!=='발행 담당')throw Error('발행 담당 보존');
              const manual=MindexBulletin.resolveSource({service:{id:service.id,service_type_id:'young_adult',service_date:'2026-11-22'},
                sections:rows.sections,elements:[row],linkedWorship:true});
              if(MindexBulletin.applySourceSnapshot(manual,snapshot).announcer!==row.person)throw Error('직접 입력 담당 변경');
              return bulletin.announcer===row.person && bulletin.news==='주간 소식 원문';
            }""")
            print(engine, "PASS announcement editor body, inline assignee, saved person and linked bulletin")
            browser.close()
finally:
    server.shutdown()
