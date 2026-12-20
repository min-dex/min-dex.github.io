"""Actual left input -> preparation -> atomic failure/retry/reopen, memory server only."""
import os
os.environ['MINDEX_SMOKE_OFFLINE']='1'
from urllib.parse import urlsplit
from smoke_app import install_worship_patch_fixture
from smoke_app import start_local_app_server,sync_playwright,launch_chromium,prepare_server_state_fixture
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine,theme in ((engine,theme) for engine in ('chromium','webkit') for theme in ('light','dark')):
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   try:
    page=browser.new_page(viewport={'width':390,'height':700},color_scheme=theme)
    page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc and r.request.method in ('GET','HEAD') else r.abort())
    page.add_init_script('window.open=()=>null')
    page.route('**/mindex-release.json*',lambda r:r.fulfill(json={'version':'inline-source-test'}))
    install_worship_patch_fixture(page)
    page.goto(url+'?mindexSmokeRaw=1');page.wait_for_function("typeof saveWorshipServiceInstance==='function' && !!refs.songList && !document.body.classList.contains('ui-booting')")
    prepare_server_state_fixture(page)
    print(engine,theme,page.evaluate('''async(theme)=>{
                      document.body.dataset.theme=theme;
                      // This fixture supplies the legacy atomic protocol; native activation has its own smoke.
                      globalThis.MINDEX_SINGLE_SONG_BOOTSTRAP_READY=false;
                      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
                      const sid=crypto.randomUUID();
                      const service={id:sid,type_id:'fixture',date:'2026-10-12',title:'Fixture',_worshipSourceRef:{}};
                      state.services=[service]; state.selectedServiceId=sid;state.songs=[];
                      state.dirty.service=false;state.dirtyServiceElementIds.clear();state.dirtyServiceStructureIds.clear();
                      state.loadedWorshipServiceIds=new Set([sid]);state.templateElementSuppressions.clear();
                      state.serviceAliasSupported=true;
                      const items=['First','Second','Third'].map((title,i)=>normalizeServiceItem({
                        id:crypto.randomUUID(),service_id:sid,label:i===2?'설교':i?'대표기도':'광고',raw_title:title,
                        _worshipSectionKey:i===2?'sermon':i?'prayer':'announcements',_worshipSectionTitle:i===2?'설교':i?'대표기도':'광고',
                        _worshipSlotKey:'test.'+i,_worshipElementTemplateModified:true,
                        memo:serializeServiceItemMemo({elementType:i?'title_person':'body',inputMode:'text'})},i));
                      const regions={welcome:'상단 문구',news:'1. 기존 소식',footer:'하단 문구'};
                      items[0].raw_title='인도자';
                      items[0].assignee='명시 담당';
                      items[0].memo=serializeServiceItemMemo({elementType:'plain_text',inputMode:'text',announcementRegions:regions,
                        slides:[regions.welcome,regions.news,regions.footer]});
                      const typed={inputMode:true,contentState:true};
                      worshipElementTypedStateColumns=async()=>typed;
                      const originalRefresh=refreshPresenterForService;
                      refreshPresenterForService=()=>{};
                      const rows=buildWorshipPersistenceRows(service,items,{}, {},{elementTypedStateColumns:typed});
                      sanitizeWorshipPersistenceRows(rows,{elementTypedStateColumns:typed});compactWorshipPersistenceRows(rows);
                      state.worshipSections=structuredClone(rows.sections);state.worshipElements=structuredClone(rows.elements);
                      state.serviceItems={[sid]:groupWorshipElements(rows.sections,rows.elements)[sid]};
                      const initial={serviceId:sid,serviceTypeId:'fixture',serviceDate:service.date,
                        metadataPatch:{title:'Fixture'},
                        sections:rows.sections.map(({id,service_id,created_at,updated_at,...patch})=>({id,patch})),
                        elements:rows.elements.map(({id,section_id,created_at,updated_at,...patch})=>({id,sectionId:section_id,patch})),
                        document:buildServiceDocumentSnapshot(service,state.serviceItems[sid])};
                      let db={revision:'1',service:{id:sid,service_type_id:'fixture',service_date:service.date,title:'Fixture',source_ref:{mindexServiceDocument:initial.document}},
                        ...structuredClone(rows),slides:[]};
                      service._worshipSourceRef=structuredClone(db.service.source_ref);
                      const writes=[];let failure=false,duringSave=null;
                      state.client={from(){throw Error('Legacy table write attempted')},rpc:async(name,{sid:readId,req})=>{
                        if(name==='get_worship_service_v1')return {data:structuredClone(db)};
                        check(name==='save_worship_service_v1','wrong RPC');
                        if(failure)return {error:{code:'P0001',message:'INJECTED_FAILURE'}};
                        check(req.expectedRevision===db.revision,'stale token');writes.push(structuredClone(req));
                        for(const [key,patches] of [['sections',req.sectionPatches],['elements',req.elementPatches]]) {
                          for(const change of patches){const row=db[key].find(x=>x.id===change.id);applyWorshipFixturePatch(row,change.patch);
                            for(const [field,keys] of Object.entries(change.removeKeys||{}))for(const key of keys)delete row[field][key];}
                        }
                        db.sections.push(...req.newSections.map(x=>({id:x.id,service_id:sid,...x.patch})));
                        db.elements.push(...req.newElements.map(x=>({id:x.id,section_id:x.sectionId,...x.patch})));
                        for(const move of req.elementMoves)db.elements.find(x=>x.id===move.id).section_id=move.sectionId;
                        db.elements=db.elements.filter(x=>!req.deleteElementIds.includes(x.id));
                        db.sections=db.sections.filter(x=>!req.deleteSectionIds.includes(x.id));
                        applyWorshipFixturePatch(db.service,req.metadataPatch);
                        db.service.source_ref={...db.service.source_ref,mindexServiceDocument:req.document};
                        db.revision=String(Number(db.revision)+1);
                        if(duringSave){const callback=duringSave;duringSave=null;callback();}
                        return {data:{aggregate:structuredClone(db),committedRevision:db.revision,replayed:false}};
                      }};
                      const client=await worshipAtomicClient();await client.read(sid);

                      state.module='presenter';state.serviceTypes=[{id:'fixture',name:'검증 예배'}];state.serviceError='';state.connectionError='';state.search='';
                      document.body.dataset.module='presenter';document.body.classList.remove('ui-booting');
                      renderServiceList();renderPresenterDetail();
                      const supported=serviceSupportsBulletin;
                      serviceSupportsBulletin=row=>row.id===sid;
                      const newsId=db.elements[0].id;
                      const historic=structuredClone(db.elements);
                      historic[0].body=historic[0].title='오늘도 **청소년부 예배**에 오신 여러분을 환영합니다.\\n\\n① 11월 1일 이전 소식';
                      delete historic[0].config.bodySlideLengths;
                      const current=groupWorshipElements(db.sections,historic)[sid].find(t=>t.id===newsId);
                      check(!current.raw_title.includes('11월')&&!parseServiceItemMemo(current.memo).slides.join('').includes('11월')&&current.raw_title.includes(regions.news)&&historic[0].body.includes('11월'),'stale announcement mirror');
                      historic[0].config.announcementRegions={welcome:'',news:'',footer:''};
                      const empty=groupWorshipElements(db.sections,historic)[sid].find(t=>t.id===newsId);
                      check(!empty.raw_title&&!parseServiceItemMemo(empty.memo).slides.length,'cleared announcement revived');

                      const savedNews=await saveBulletinAnnouncement(state.client,sid,newsId,regions.news,'① 주보 수정');
                      check(savedNews==='① 주보 수정'&&writes.at(-1).elementPatches.length===1&&writes.at(-1).elementPatches[0].id===newsId,'wrong bulletin patch');
                      let refused=false;
                      try{await saveBulletinAnnouncement(state.client,sid,newsId,regions.news,'stale')}catch{refused=true}
                      check(refused&&writes.length===1,'stale bulletin overwrote worship');
                      await saveBulletinAnnouncement(state.client,sid,newsId,savedNews,regions.news);
                      serviceSupportsBulletin=supported;
                      writes.length=0;
                      renderServiceList();renderPresenterDetail();
                      for(const toggle of refs.songList.querySelectorAll('[data-presenter-inline-toggle]'))toggle.click();
                      const field=refs.songList.querySelector('[data-presenter-preparation-field-label="광고"]');
                      check(field?.value===regions.news,'left announcement must show weekly news body');
                      const editedNews='1. 왼쪽에서 입력한 공지\\n같은 항목의 상세\\n\\n2. 다음 소식';
                      field.focus();field.value=editedNews;field.dispatchEvent(new Event('input',{bubbles:true}));
                      const titleField=refs.songList.querySelector('[data-presenter-preparation-field-label="설교 제목"]');
                      const personField=refs.songList.querySelector('[data-presenter-preparation-field-label="설교자"]');
                      check(titleField&&personField,'separate sermon inputs missing');
                      titleField.value='사랑 / 믿음';titleField.dispatchEvent(new Event('input',{bubbles:true}));
                      personField.value='김민수 목사';personField.dispatchEvent(new Event('input',{bubbles:true}));
                      const beforeOutput=JSON.stringify(state.presenter);
                      await applyPresenterPreparationInput(sid);
                      check(serviceAnnouncementRegions(state.serviceItems[sid].find(i=>i.label==='광고')).news===editedNews,'real preparation did not update item');
                      const sermon=state.serviceItems[sid].find(item=>item.label==='설교');
                      check(sermon.raw_title==='사랑 / 믿음'&&sermon.assignee==='김민수 목사','title delimiter was parsed as assignee');
                      const draftBefore=JSON.stringify(state.serviceItems[sid]);failure=true;
                      try{await saveWorshipServiceInstance(service);throw Error('failure accepted')}catch(e){check(e.message==='INJECTED_FAILURE',e.message)}
                      check(JSON.stringify(state.serviceItems[sid])===draftBefore,'failure lost input');check(!client.pending(sid),'failed save blocked retry');
                      const retained=presenterPreparationDraftForService(sid);check(JSON.stringify(retained).includes('왼쪽에서 입력한 공지'),'failed save lost left draft');
                      failure=false;duringSave=()=>{field.value='저장 중 추가 입력';field.dispatchEvent(new Event('input',{bubbles:true}));};await saveWorshipServiceInstance(service);
                      check(field.isConnected&&field.value==='저장 중 추가 입력'&&JSON.stringify(presenterPreparationDraftForService(sid)).includes('저장 중 추가 입력'),'receipt overwrote newer left input');
                      check(writes.length===1,'retry wrote unexpected count');
                      check(JSON.stringify(db).includes('왼쪽에서 입력한 공지'),'atomic server receipt missing input');
                      state.serviceItems[sid]=groupWorshipElements(db.sections,db.elements)[sid];
                      delete state.presenterPreparationDrafts[sid];renderServiceList();renderPresenterDetail();
                      const reopened=state.serviceItems[sid].find(i=>i.label==='광고');
                      const restored=serviceAnnouncementRegions(reopened);
                      check(restored.news===editedNews && restored.welcome===regions.welcome && restored.footer==='◈ '+regions.footer,'reopen lost announcement regions');
                      check(reopened.raw_title==='인도자' && JSON.stringify(parseServiceItemMemo(reopened.memo).slides)===JSON.stringify([regions.welcome,editedNews,regions.footer]),'announcement changed independent title or slide boundaries');
                      check(reopened.assignee==='명시 담당','reopen lost explicit announcement assignee');
                      const summary=serviceItemSummaryDisplayParts(reopened,service).title;
                      check(summary.includes('왼쪽에서 입력한 공지') && summary.includes('명시 담당') && !summary.includes('인도자'),'closed row shows unrelated title');
                      const preview=buildPresenterSlidesForServiceItem(reopened,service,0).filter(slide=>slide.announcementRegions);
                      const numberedNews=editedNews.replace(/^1\. /,'① ').replace(/\\n2\. /,'\\n② ');
                      check(preview.length===1 && preview[0].announcementRegions.news===numberedNews,'preview pages lost ordered multiline news or blank lines');
                      check(preview.every(slide=>slide.announcementRegions.welcome===restored.welcome && slide.announcementRegions.footer===restored.footer),'preview pages lost welcome/footer');
                      const legacy=structuredClone(reopened);
                      legacy.memo=serializeServiceItemMemo({elementType:'plain_text',inputMode:'text',slides:['1. 소식\\n설명','2. 소식']});
                      check(serviceAnnouncementRegions(legacy).news==='1. 소식\\n설명\\n\\n2. 소식','legacy news lost numbering or paragraphs');
                      applyServiceAnnouncementRegion(legacy,'news','1. 소식\\n설명\\n\\n2. 변경');
                      check(JSON.stringify(parseServiceItemMemo(legacy.memo).slides)===JSON.stringify(['1. 소식\\n설명','2. 변경']),'legacy edit lost slide boundaries');
                      const cleared=structuredClone(reopened);
                      for(const key of ['news','welcome','footer'])applyServiceAnnouncementRegion(cleared,key,'');
                      check(!liturgicalBodyText(cleared,parseServiceItemMemo(cleared.memo),'',service),'cleared announcement fell back to independent title');
                      check(presenterPreparationStructuredFields(service).find(f=>f.label==='광고').value===editedNews,'fresh sidebar news changed on reopen');
                      check(JSON.stringify(state.presenter)===beforeOutput,'edit/save touched output');
                      for(const input of refs.songList.querySelectorAll('[data-presenter-preparation-field]')) {
                        input.value=input.dataset.preparationRole==='assignee'?'김민수 집사':'완료된 공지';
                        input.dispatchEvent(new Event('input',{bubbles:true}));
                      }
                      renderServiceList();
                      check(!refs.songList.querySelector('.svc-outline-editor').hidden,'pending input auto-collapsed');
                      await applyPresenterPreparationInput(sid);
                      check(presenterPreparationFieldValues(service,presenterPreparationDefaultDraftForService(service)).every(row=>row.value),'fixture incomplete');
                      const firstPanel=refs.songList.querySelector('.svc-outline-editor');
                      check(!firstPanel.hidden,'apply without confirmed save collapsed editor');
                      const button=firstPanel.querySelector('[data-presenter-inline-apply]');
                      const inputs=[...firstPanel.querySelectorAll('[data-presenter-preparation-field]')];
                      const values=inputs.map(field=>field.value);
                      const beforeRetry=writes.length;
                      failure=true;check(!await commitPresenterInlineInput(firstPanel),'failed inline save reported success');
                      check(firstPanel.isConnected&&!firstPanel.hidden,'failed inline save collapsed or replaced editor');
                      check(inputs.every((field,i)=>field.isConnected&&field.value===values[i]),'failed inline save lost input');
                      check(button.isConnected&&!button.disabled&&button.getAttribute('aria-busy')==='false','same save button not ready for retry');
                      failure=false;
                      const saved=new Promise((resolve,reject)=>{
                        const observer=new MutationObserver(()=>{
                          if(firstPanel.hidden){observer.disconnect();clearTimeout(timeout);resolve();}
                        });
                        const timeout=setTimeout(()=>{observer.disconnect();reject(Error('retry button did not save'));},3000);
                        observer.observe(firstPanel,{attributes:true,attributeFilter:['hidden']});
                      });
                      button.click();
                      await saved;
                      check(writes.length===beforeRetry+1,'retry button did not commit exactly once');
                      check(refs.songList.querySelector('.svc-outline-editor').hidden,'confirmed inline save did not collapse');
                      refs.songList.querySelector('[data-presenter-inline-toggle]').click();renderServiceList();
                      check(!refs.songList.querySelector('.svc-outline-editor').hidden,'manual reopen lost');
                      const edit=refs.songList.querySelector('[data-presenter-preparation-field]');edit.focus();edit.value='아직 반영하지 않은 입력';edit.dispatchEvent(new Event('input',{bubbles:true}));
                      renderServiceList();
                      check(!refs.songList.querySelector('.svc-outline-editor').hidden&&edit.value==='아직 반영하지 않은 입력','new draft auto-collapsed');
                      const other={id:crypto.randomUUID(),type_id:'fixture',date:'2026-10-13',title:'Other'};
                      state.services.push(other);state.serviceItems[other.id]=[];state.loadedWorshipServiceIds.add(other.id);
                      state.selectedServiceId=other.id;renderServiceList();renderPresenterDetail();
                      state.selectedServiceId=sid;renderServiceList();renderPresenterDetail();
                      let returned=refs.songList.querySelector('[data-presenter-preparation-field]');
                      check(returned.value==='아직 반영하지 않은 입력','service return lost pending input');
                      for(let i=0;i<2;i++)refs.songList.querySelector('[data-presenter-inline-toggle]').click();
                      returned=refs.songList.querySelector('[data-presenter-preparation-field]');
                      check(returned.value==='아직 반영하지 않은 입력'&&!returned.closest('.svc-outline-editor').hidden,'collapse/reopen lost pending input');
                      check(JSON.stringify(state.presenter)===beforeOutput,'service return changed output');
                      refreshPresenterForService=originalRefresh;
                      const order=()=>[...refs.songList.querySelectorAll('.service-outline-row--section')].map(el=>el.dataset.serviceOutlineItemId);
                      const board=()=>[...refs.detailPane.querySelectorAll('.svc-board-subgroup-control-item[data-service-item-id]')].map(el=>el.dataset.serviceItemId);
                      const [one,two]=order();
                      const down=refs.songList.querySelector('[data-service-section-action=down]');
                      const originalConfirm=window.confirm;
                      let prompt='';
                      window.confirm=message=>{prompt=message;return false};
                      const priorOrder=order().join();
                      down.focus();down.click();
                      check(prompt.includes('뒤로')&&order().join()===priorOrder,'cancelled move changed order');
                      window.confirm=()=>true;
                      down.focus();down.click();
                      window.confirm=originalConfirm;
                      check(one&&two&&order()[0]===two&&board().indexOf(two)>=0&&board().indexOf(two)<board().indexOf(one),JSON.stringify({one,two,left:order(),board:board()}));
                      const pendingField=refs.songList.querySelector('[data-inline-element-id="'+one+'"] [data-presenter-preparation-field]');
                      check(pendingField?.value==='아직 반영하지 않은 입력','section move detached pending input');
                      const pair=state.serviceItems[sid].slice(0,2);
                      const extra={...pair[0],id:crypto.randomUUID(),label:'추가 항목',raw_title:'다음',_worshipElementOrder:2,_worshipSlotKey:'test.extra'};
                      state.serviceItems[sid]=normalizeServiceItemsInCurrentOrder([pair[0],extra,...state.serviceItems[sid].slice(1)]);
                      renderServiceList();renderPresenterDetail();
                      const move=refs.detailPane.querySelector('[data-presenter-inline-item-action=down][data-service-item-index="0"]');
                      check(move,'missing element move');move.focus();move.click();
                      const children=[...refs.songList.querySelectorAll('[data-inline-element-id]')].map(el=>el.dataset.inlineElementId);
                      check(board()[0]===extra.id&&board()[1]===two&&children.indexOf(extra.id)>=0&&children.indexOf(extra.id)<children.indexOf(two),JSON.stringify({two,extra:extra.id,children,board:board()}));
                      document.activeElement.blur();
                      check(handleServiceEditUndo({target:document.body,key:'z',ctrlKey:true,preventDefault(){}}),'undo ignored');
                      check(board()[0]===two&&board()[1]===extra.id&&order()[0]===two,'undo left stale order');
                      const plus=refs.songList.querySelector('[aria-label="설교 항목 추가"]');
                      const count=writes.length;
                      plus.focus();plus.click();
                      const popup=document.querySelector('.svc-element-picker[open]');
                      check(popup&&popup.scrollWidth<=popup.clientWidth,'add dialog missing or clipped');
                      popup.querySelector('input').value='추가 안내';
                      popup.querySelector('[type=submit]').click();
                      const inserted=state.serviceItems[sid].find(i=>i.label==='추가 안내');
                      check(inserted&&board().includes(inserted.id)&&refs.songList.textContent.includes('추가 안내'),'addition missing on board or outline');
                      check(writes.length===count&&state.dirtyServiceStructureIds.has(sid),'unexpected write');
                      check(refs.songList.querySelector('[data-inline-element-id="'+one+'"] [data-presenter-preparation-field]')?.value==='아직 반영하지 않은 입력','addition lost draft');
                      return 'PASS real input/save retry/reopen, service return, inline save confirmation and pending preservation';
    }''',theme),flush=True)
    page.unroute_all(behavior='wait')
   finally:browser.close()
finally:server.shutdown()
