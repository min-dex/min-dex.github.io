"""Exercise the actual app save functions, offline, and export their RPC requests."""
import json
import sys
import traceback
from pathlib import Path
from urllib.parse import urlsplit
from smoke_app import install_worship_patch_fixture
from smoke_app import launch_chromium, start_local_app_server, sync_playwright
from smoke_app import prepare_server_state_fixture


SAVE_SETUP = '''
                      // This fixture supplies the legacy atomic protocol; native activation has its own smoke.
                      globalThis.MINDEX_SINGLE_SONG_BOOTSTRAP_READY=false;
                      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
                      const sid=crypto.randomUUID();
                      const service={id:sid,type_id:'fixture',date:'2026-10-12',title:'Fixture',_worshipSourceRef:{}};
                      state.services=[service]; state.selectedServiceId=sid;state.songs=[];
                      state.dirty.service=false;state.dirtyServiceElementIds.clear();state.dirtyServiceStructureIds.clear();
                      state.loadedWorshipServiceIds=new Set([sid]);state.templateElementSuppressions.clear();
                      state.serviceAliasSupported=true;
                      const items=['First','Second'].map((title,i)=>normalizeServiceItem({
                        id:crypto.randomUUID(),service_id:sid,label:'Test '+i,raw_title:title,
                        _worshipSectionKey:'test',_worshipSectionTitle:'Test',
                        _worshipSlotKey:'test.'+i,_worshipElementTemplateModified:true,
                        memo:serializeServiceItemMemo({elementType:'title_person',inputMode:'title_person'})},i));
                      const typed={inputMode:true,contentState:true};
                      worshipElementTypedStateColumns=async()=>typed;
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
                      let db={revision:'1',service:{id:sid,service_type_id:'fixture',service_date:service.date,title:'Fixture',worship_leader:'서버에서 지정한 인도자',source_ref:{mindexServiceDocument:initial.document}},
                        ...structuredClone(rows),slides:[]};
                      service._worshipSourceRef=structuredClone(db.service.source_ref);
                      const writes=[];let failure=false,duringSave=null,timeoutOnce=false,timedOut=null;
                      state.client={from(){throw Error('Legacy table write attempted')},rpc:async(name,{sid:readId,req})=>{
                        if(name==='get_worship_service_v1')return {data:structuredClone(db)};
                        check(name==='save_worship_service_v1','wrong RPC');
                        if(failure)return {error:{code:'P0001',message:'INJECTED_FAILURE'}};
                        if(timeoutOnce){
                          timeoutOnce=false;timedOut=structuredClone(req);
                          return {error:{code:'57014',message:'canceling statement due to statement timeout'}};
                        }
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
'''


def check_reconnect(browser, url, origin, engine):
    context = browser.new_context()
    try:
        context.route('**/*', lambda r: r.continue_() if urlsplit(r.request.url).netloc == origin else r.abort())
        page = context.new_page()
        install_worship_patch_fixture(page)
        page.goto(url)
        page.wait_for_function("window.MINDEX_WORSHIP_LIVE && !document.body.classList.contains('ui-booting')")
        prepare_server_state_fixture(page)
        page.evaluate('''async () => {
          const refresh = refreshPresenterForService;
        ''' + SAVE_SETUP + '''
          refreshPresenterForService = refresh;
          window.sid = sid;
          window.counts = () => [writes.length, attempts.length, Boolean(client.pending(sid))];
          const attempts = [], rpc = state.client.rpc;
          state.client.rpc = async (name, args) => {
            if (name !== 'save_worship_service_v1') return rpc(name,args);
            attempts.push(args.req);
            if (writes.some(r => r.requestId === args.req.requestId)) {
              check(JSON.stringify(attempts.at(-2))===JSON.stringify(args.req),'changed retry');
              return {data:{aggregate:structuredClone(db),committedRevision:db.revision,replayed:true}};
            }
            const result = await rpc(name,args);
            if (window.dropReply) { window.dropReply=false; throw Error('Failed to fetch'); }
            return result;
          };
          const stateRpc=window.__mindexStateFixtureRpc;
          window.__mindexStateFixtureRpc=async(...args)=>{
            if(!navigator.onLine) return {error:{message:'Failed to fetch'}};
            if(window.slowJournal && args[0]==='mindex_state_write_v1'){
              window.slowJournal=false; await new Promise(resolve=>setTimeout(resolve,450));
            }
            return stateRpc(...args);
          };
          window.edit = title => {
            const item=state.serviceItems[sid][0];
            item.raw_title=title; state.dirty.service=true;
            state.dirtyServiceElementIds.set(sid,new Set([item.id]));
          };
          window.titleNow=()=>state.serviceItems[sid][0].raw_title;
          window.savedTitle=()=>writes.at(-1)?.document;
          canUseClientData=()=>false; songCatalogLoaded=true;
          state.module='presenter';
          state.client.from=()=>({select:()=>({eq:()=>({single:async()=>({data:{id:sid,save_revision:1}})})})});
          hydratePresenterServiceData=async()=>{};
          buildServicePresenterSlides=()=>[presenterReadySlide(service),...['ONE','TWO'].map(text=>({id:text,type:'lyrics',layout:'lower_bar_text',text}))];
          hydratePresenterOutputInBackground=()=>{};
          preparePresenterService(sid); selectPresenterBoardSlide(sid,1,{render:false});
          document.body.innerHTML='<button id="launch">시작</button>';
          document.querySelector('#launch').onclick=()=>runPresenterAction('open',sid);
        }''')
        with page.expect_popup(timeout=7000) as popup:
            page.click('#launch')
        out = popup.value
        out.wait_for_function("document.body.innerText.includes('ONE')", timeout=7000)
        context.set_offline(True)
        page.wait_for_function('!navigator.onLine')
        assert not page.evaluate("edit('Offline draft');saveServiceItemPatch(sid,0,{silent:true})")
        assert page.evaluate("titleNow()==='Offline draft' && state.dirty.service && !counts()[0]")
        page.evaluate("runPresenterAction('jump',sid,{index:2})")
        out.wait_for_function("document.body.innerText.includes('TWO')", timeout=5000)
        page.evaluate("window.slowJournal=true")
        context.set_offline(False)
        page.wait_for_function("counts()[0]===1 && !state.saving", timeout=5500)
        assert page.evaluate("JSON.stringify(savedTitle()).includes('Offline draft')")
        out.evaluate("window.heldFrame=document.querySelector('.presenter-output-layer.is-active .presenter-slide')")
        assert out.evaluate("!!heldFrame")
        context.set_offline(True)
        page.wait_for_function('!navigator.onLine')
        assert not page.evaluate("edit('Offline full');saveService(sid,{silent:true,renderAfterSave:false})")
        context.set_offline(False)
        page.wait_for_function("counts()[0]===2 && !state.saving", timeout=5500)
        assert page.evaluate("JSON.stringify(savedTitle()).includes('Offline full') && !state.dirty.service")
        page.evaluate("edit('Reply lost');window.dropReply=true")
        assert not page.evaluate("saveService(sid,{silent:true,renderAfterSave:false})")
        assert page.evaluate("counts()") == [3,3,True]
        page.evaluate("for(let i=0;i<3;i++)window.dispatchEvent(new Event('online'))")
        page.wait_for_function("!counts()[2] && !state.saving", timeout=5500)
        page.wait_for_timeout(450)
        assert page.evaluate("counts()") == [3,4,False]
        assert page.evaluate("titleNow()==='Reply lost' && !state.dirty.service")
        assert out.evaluate("heldFrame===document.querySelector('.presenter-output-layer.is-active .presenter-slide') && document.body.innerText.includes('TWO')")
        context.set_offline(True)
        page.wait_for_function('!navigator.onLine')
        assert not page.evaluate("edit('Earlier');saveService(sid,{silent:true,renderAfterSave:false})")
        page.evaluate("edit('Newer unsaved input')")
        context.set_offline(False)
        page.wait_for_function('navigator.onLine')
        page.wait_for_timeout(850)
        assert page.evaluate("titleNow()==='Newer unsaved input' && state.dirty.service && counts()[1]===4")
        assert out.evaluate("heldFrame===document.querySelector('.presenter-output-layer.is-active .presenter-slide') && document.body.innerText.includes('TWO')")
        # Only a confirmed private draft can survive losing the controller.
        page.evaluate("MINDEX_EDITOR_DRAFTS.capture()")
        page.wait_for_function("""MINDEX_SERVER_STORAGE.keys('local').some(k =>
            k.startsWith('mindex.editor.draft.v2:service:'+sid+':') &&
            MINDEX_SERVER_STORAGE.getItem('local',k)?.includes('Newer unsaved input'))""",timeout=6000)
        service_id=page.evaluate('sid')
        page.close()
        replacement=context.new_page()
        replacement.goto(url)
        replacement.wait_for_function("window.MINDEX_EDITOR_DRAFTS && !document.body.classList.contains('ui-booting')")
        prepare_server_state_fixture(replacement)
        assert replacement.evaluate("""id=>MINDEX_SERVER_STORAGE.keys('local').some(k =>
            k.startsWith('mindex.editor.draft.v2:service:'+id+':') &&
            MINDEX_SERVER_STORAGE.getItem('local',k)?.includes('Newer unsaved input'))""",arg=service_id)
        print('PASS',engine,'popup offline navigation, reconnect, exact replay, draft after controller close')
    finally:
        context.close()


def main():
    server, url = start_local_app_server()
    origin = urlsplit(url).netloc
    fixtures = []
    try:
        with sync_playwright() as p:
            for engine in ('chromium', 'webkit'):
                browser = launch_chromium(p) if engine == 'chromium' else p.webkit.launch()
                try:
                    page = browser.new_page()
                    check_reconnect(browser, url, origin, engine)
                    page.route('**/*', lambda route: route.continue_()
                               if urlsplit(route.request.url).netloc == origin else route.abort())
                    install_worship_patch_fixture(page)
                    page.goto(url + '?output=presenter&mindexSmokeRaw=1', wait_until='domcontentloaded')
                    page.wait_for_function("typeof saveWorshipServiceInstance==='function'")
                    prepare_server_state_fixture(page)
                    fixtures.append(page.evaluate('''async () => {
''' + SAVE_SETUP + '''
                      const loadedItems=state.serviceItems[sid];
                      delete state.serviceItems[sid];
                      try {await saveWorshipServiceInstance(service);throw Error('missing detail saved')}
                      catch(e){check(e.message.includes('목록이 변경')&&writes.length===0,'missing detail deleted rows')}
                      state.serviceItems[sid]=loadedItems;
                      const [first,second]=state.serviceItems[sid];
                      first.raw_title='Saved first';second.raw_title='Sibling UNSAVED';
                      const saved=await saveWorshipServiceElementPatch(service,first.id);
                      check(saved.unchanged,'element receipt not acknowledged');
                      check(writes[0].elementPatches.length===1,'sibling included in element patch');
                      check(!JSON.stringify(writes[0].document).includes('Sibling UNSAVED'),'sibling leaked into document');
                      check(state.serviceItems[sid].find(x=>x.id===second.id).raw_title==='Sibling UNSAVED','sibling draft lost');
                      const before=JSON.stringify({sections:state.worshipSections,elements:state.worshipElements,source:service._worshipSourceRef});
                      failure=true;
                      try {await saveWorshipServiceInstance(service);throw Error('failure accepted')}catch(e){check(e.message==='INJECTED_FAILURE',e.message)}
                      check(before===JSON.stringify({sections:state.worshipSections,elements:state.worshipElements,source:service._worshipSourceRef}),'failed save changed baseline');
                      check(!client.pending(sid),'rolled-back request still pending');failure=false;
                      const originalCapture=captureWorshipRecoverySnapshot, beforeRecoveryWrites=writes.length;
                      captureWorshipRecoverySnapshot=async ()=>{
                        state.serviceItems[sid].find(x=>x.id===second.id).raw_title='Typed during recovery';
                      };
                      let interrupted=false;
                      try {await saveWorshipServiceInstance(service);}
                      catch(error){interrupted=error.message.includes('다시 저장');}
                      finally {captureWorshipRecoverySnapshot=originalCapture;}
                      check(interrupted&&writes.length===beforeRecoveryWrites,'recovery delay wrote a newer draft');
                      const pendingDraft=state.serviceItems[sid].find(x=>x.id===second.id);
                      check(pendingDraft.raw_title==='Typed during recovery','recovery delay lost a newer draft');
                      const journal=MINDEX_SERVER_STORAGE.journal,prepare=journal.prepareJournal;
                      let blocked=false,prepared=false;
                      journal.prepareJournal=async(...args)=>{
                        await prepare(...args);
                        prepared=true;
                        pendingDraft.raw_title='Typed after prepare';
                      };
                      try {await saveWorshipServiceInstance(service);}
                      catch(error){blocked=error.message.includes('다시 저장');}
                      finally {journal.prepareJournal=prepare;}
                      check(prepared&&blocked&&writes.length===beforeRecoveryWrites,'prepared full save sent an obsolete request');
                      check(!client.pending(sid)&&pendingDraft.raw_title==='Typed after prepare','stale request or lost edit');
                      const savedDraft=JSON.parse(MINDEX_SERVER_STORAGE.getItem('local',worshipRecoveryLatestSnapshotKey(sid)));
                      check(savedDraft.reason==='before-full-save','missing full recovery snapshot');
                      pendingDraft.raw_title='Sibling UNSAVED';
                      duringSave=()=>{state.serviceItems[sid].find(x=>x.id===second.id).raw_title='Newer local edit'};
                      timeoutOnce=true;
                      const full=await saveWorshipServiceInstance(service);
                      check(timedOut && writes.length===2 && JSON.stringify(writes[1])===JSON.stringify(timedOut),'timeout changed the save or committed twice');
                      for(const phase of ['recovery','prepare','rpc','retry','cleanup']){
                        const samples=performance.getEntriesByName('mindex.save.'+phase,'measure');
                        check(samples.length===1 && samples[0].duration>=0,'missing or unbounded timing '+phase);
                      }
                      check(db.service.worship_leader==='서버에서 지정한 인도자','save cleared the server-managed worship leader');
                      check(!full.unchanged,'newer draft marked clean');
                      check(JSON.stringify(writes[1].document).includes('Sibling UNSAVED'),'full save omitted captured draft');
                      check(!JSON.stringify(writes[1].document).includes('Newer local edit'),'inflight edit leaked');
                      check(state.serviceItems[sid].find(x=>x.id===second.id).raw_title==='Newer local edit','inflight edit lost');
                      await saveWorshipServiceInstance(service);
                      const beforeNoop=writes.length, revisionBeforeNoop=db.revision;
                      await saveWorshipServiceInstance(service);
                      check(writes.length===beforeNoop && db.revision===revisionBeforeNoop,'unchanged full save still wrote');
                      await saveWorshipServiceElementPatch(service,first.id);
                      const afterElement=writes.length;
                      await saveWorshipServiceElementPatch(service,first.id);
                      check(writes.length===afterElement,'repeated unchanged element still wrote');
                      // A background read while the user edits must not advance the write baseline.
                      const oldRevision=client.baseline(sid).revision;db.revision='99';
                      state.dirtyServiceElementIds.set(sid,new Set([second.id]));
                      await fetchWorshipRowsForServiceIds([sid]);
                      check(client.baseline(sid).revision===oldRevision,'background read rebased dirty draft');
                      return {initial,writes};
                    }'''))
                    assert getattr(page, '_full_snapshot_batches', 0) > 0, 'full save missed snapshot batch'
                    print(f'PASS {engine}: actual full/element RPC paths, rollback, sibling/inflight draft isolation, no legacy fallback')
                    fixtures.append(page.evaluate('''async () => {
                      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
                      const source={id:crypto.randomUUID(),date:'2026-10-12',type_id:'sunday-second'};
                      const target={id:crypto.randomUUID(),date:source.date,type_id:'sunday-main'};
                      const make=(service,title)=>normalizeServiceItem({id:crypto.randomUUID(),service_id:service.id,
                        label:'설교 제목',raw_title:title,assignee:'담당',_worshipSectionKey:'sermon',_worshipSectionTitle:'설교',
                        _worshipSlotKey:'sermon.title',memo:serializeServiceItemMemo({elementType:'title_person',inputMode:'text'})});
                      const previous=make(source,'Original'),edited={...previous,raw_title:'Edited'};
                      state.services=[source,target];state.selectedServiceId=source.id;state.dirty.service=false;
                      state.dirtyServiceElementIds.clear();state.dirtyServiceStructureIds.clear();state.loadedWorshipServiceIds.clear();
                      state.worshipSections=[];state.worshipElements=[];state.serviceItems={[source.id]:[edited]};
                      loadSongsForIds=async()=>{};
                      const typed={inputMode:true,contentState:true};
                      const rows=buildWorshipPersistenceRows(target,[make(target,'Original')],{},{},{elementTypedStateColumns:typed});
                      sanitizeWorshipPersistenceRows(rows,{elementTypedStateColumns:typed});compactWorshipPersistenceRows(rows);
                      const items=groupWorshipElements(rows.sections,rows.elements)[target.id];
                      const initial={serviceId:target.id,serviceTypeId:'sun_3rd',serviceDate:source.date,metadataPatch:{title:'Sync fixture'},
                        sections:rows.sections.map(({id,service_id,created_at,updated_at,...patch})=>({id,patch})),
                        elements:rows.elements.map(({id,section_id,created_at,updated_at,...patch})=>({id,sectionId:section_id,patch})),
                        document:buildServiceDocumentSnapshot(target,items)};
                      let db={revision:'1',service:{id:target.id,service_type_id:'sun_3rd',service_date:source.date,
                        source_ref:{mindexServiceDocument:initial.document}},...structuredClone(rows),slides:[]};
                      const writes=[];let fail=true;
                      state.client={from(){throw Error('Legacy sync write attempted')},rpc:async(name,{req})=>{
                        if(name==='get_worship_service_v1')return {data:structuredClone(db)};
                        check(name==='save_worship_service_v1','wrong sync RPC');
                        if(fail)return {error:{code:'P0001',message:'INJECTED_SYNC_FAILURE'}};
                        check(req.elementPatches.length===1 && req.sectionPatches.length===0,'sync scope changed');
                        writes.push(structuredClone(req));
                        applyWorshipFixturePatch(db.elements[0],req.elementPatches[0].patch);
                        db.service.source_ref.mindexServiceDocument=req.document;db.revision='2';
                        return {data:{aggregate:structuredClone(db),committedRevision:'2',replayed:false}};
                      }};
                      const job={sourceServiceId:source.id,targetId:target.id,key:'sermon-title',previous,item:edited};
                      const before=JSON.stringify(db);
                      try{await persistSundayEditSync(job,{elementTypedStateColumns:typed});throw Error('failure accepted')}
                      catch(e){check(e.message==='INJECTED_SYNC_FAILURE',e.message)};
                      check(JSON.stringify(db)===before,'failed sync partially persisted');
                      check(state.worshipElements.length===0,'failed sync changed local baseline');
                      fail=false;await persistSundayEditSync(job,{elementTypedStateColumns:typed});
                      check(writes.length===1,'sync should commit once');
                      check(db.elements[0].title==='Edited','sync element missing');
                      check(db.service.source_ref.mindexServiceDocument.sourceText.includes('Edited'),'sync document stale');
                      check(state.serviceItems[target.id].some(x=>x.raw_title==='Edited'),'sync local receipt missing');
                      return {initial,writes};
                    }'''))
                    print(f'PASS {engine}: linked-service edit commits target/document together without legacy writes')
                except Exception:
                    traceback.print_exc()
                    raise
                finally:
                    page.unroute_all(behavior='ignoreErrors')
                    browser.close()
    finally:
        server.shutdown()
    if len(sys.argv) > 1:
        Path(sys.argv[1]).write_text(json.dumps(fixtures, ensure_ascii=False))


if __name__ == '__main__':
    main()
