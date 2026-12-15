"""Special-service outline order survives content-only save acknowledgements."""
from urllib.parse import urlsplit
from smoke_app import install_worship_patch_fixture
from smoke_app import launch_chromium, start_local_app_server, sync_playwright
server,url=start_local_app_server()
try:
 with sync_playwright() as p:
  for engine in ['chromium','webkit']:
   browser=launch_chromium(p) if engine=='chromium' else p.webkit.launch()
   try:
    page=browser.new_page()
    page.route('**/*',lambda r:r.continue_() if urlsplit(r.request.url).netloc==urlsplit(url).netloc else r.abort())
    install_worship_patch_fixture(page)
    page.goto(url+'?output=presenter&mindexSmokeRaw=1')
    page.wait_for_function("typeof saveWorshipServiceInstance==='function'")
    print(engine,page.evaluate("""async()=>{
                      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
                      const sid=crypto.randomUUID();
                      const service={id:sid,type_id:'special',date:'2026-10-12',title:'Fixture',_worshipSourceRef:{}};
                      state.services=[service]; state.selectedServiceId=sid;state.songs=[];
                      state.dirty.service=false;state.dirtyServiceElementIds.clear();state.dirtyServiceStructureIds.clear();
                      state.loadedWorshipServiceIds=new Set([sid]);state.templateElementSuppressions.clear();
                      state.serviceAliasSupported=true;
                      const items=['Fourth','First','Second','Third','Fifth','Sixth','Seventh','Eighth'].map((title,i)=>normalizeServiceItem({
                        id:crypto.randomUUID(),service_id:sid,label:'찬양 '+[4,1,2,3,5,6,7,8][i],raw_title:title,
                        _worshipSectionKey:'praise',_worshipSectionTitle:'찬양',
                        _worshipSlotKey:'praise.song.'+[4,1,2,3,5,6,7,8][i],_worshipElementTemplateModified:true,
                        memo:serializeServiceItemMemo({elementType:'praise',inputMode:'lyrics_db'})},i));
                      captureWorshipRecoverySnapshot=async()=>{};syncSharedSundayContentAfterSave=async()=>{};
                      const typed={inputMode:true,contentState:true};
                      worshipElementTypedStateColumns=async()=>typed;
                      refreshPresenterForService=()=>{};updateSaveState=()=>{};
                      const rows=buildWorshipPersistenceRows(service,items,{}, {},{elementTypedStateColumns:typed});
                      sanitizeWorshipPersistenceRows(rows,{elementTypedStateColumns:typed});compactWorshipPersistenceRows(rows);
                      state.worshipSections=structuredClone(rows.sections);state.worshipElements=structuredClone(rows.elements);
                      state.serviceItems={[sid]:groupWorshipElements(rows.sections,rows.elements)[sid]};
                      const initial={serviceId:sid,serviceTypeId:'special',serviceDate:service.date,
                        metadataPatch:{title:'Fixture'},
                        sections:rows.sections.map(({id,service_id,created_at,updated_at,...patch})=>({id,patch})),
                        elements:rows.elements.map(({id,section_id,created_at,updated_at,...patch})=>({id,sectionId:section_id,patch})),
                        document:buildServiceDocumentSnapshot(service,state.serviceItems[sid])};
                      let db={revision:'1',service:{id:sid,service_type_id:'special',service_date:service.date,title:'Fixture',source_ref:{mindexServiceDocument:initial.document}},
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
                      const {createWorshipAtomicClient}=await import('./mindex.worship-atomic-client.mjs');
                      const journal=new Map();
                      const isolatedClient=createWorshipAtomicClient({rpc:(...args)=>state.client.rpc(...args), journal:{getItem:k=>journal.get(k)||null,setItem:(k,v)=>journal.set(k,v),removeItem:k=>journal.delete(k)}});
                      worshipAtomicClient=async()=>isolatedClient;
                      const client=await worshipAtomicClient();await client.read(sid);

                      state.serviceItems[sid]=normalizeServiceItems(state.serviceItems[sid]);
                      const persistedIds=new Set(rows.elements.map(e=>e.id));
                      const identity=()=>getServiceOutlineItems(service).filter(i=>persistedIds.has(i.id)).map(i=>({id:i.id,label:i.label,slot:i._worshipSlotKey}));
                      const before=JSON.stringify(identity());
                      const ids=identity().map(i=>i.id);
                      for(const field of ['form_hint','praise_input_mode','memo_note']){
                        for(const id of ids){
                          const index=getServiceItems(sid).findIndex(i=>i.id===id);
                          const value=field==='praise_input_mode'?'score_db':field==='form_hint'?'V-C-V-C':'edited';
                          updateServiceItemField({value,dataset:{serviceId:sid,serviceItemIndex:String(index),serviceItemField:field}});
                          check(JSON.stringify(identity())===before,'content edit renumbered or moved a sibling');
                          await saveWorshipServiceElementPatch(service,id);
                          check(JSON.stringify(identity())===before,'receipt changed slot identity');
                        }
                        state.serviceItems[sid]=groupWorshipElements(db.sections,db.elements)[sid];
                        check(JSON.stringify(identity())===before,'reload changed slot identity');
                      }
                      // Picking a search result and resolving an exact title are also content edits.
                      const song={id:crypto.randomUUID(),title:'Replacement',hymn_no:1,praise_types:['hymn'],versions:[{id:crypto.randomUUID(),name:'새찬송가',praise_types:['hymn'],_worshipVersionPersisted:true}]};
                      state.songs=[song];state.hymnScoreManifest={'1':{slides:[{url:'assets/icon-192.png'}]}};state.hymnScoreManifestLoaded=true;clearSearchCaches();
                      renderCurrentServiceModuleDetail=()=>{};
                      let pendingSave;
                      saveCommittedServiceItem=(index)=>{pendingSave=saveWorshipServiceElementPatch(service,getServiceItems(sid)[index].id)};
                      for(const id of ids){
                        const index=getServiceItems(sid).findIndex(i=>i.id===id);
                        selectServiceSongForItem(index,song.id);
                        check(JSON.stringify(identity())===before,'picker changed sibling slot identity');
                        check(pendingSave,'picker did not start save');
                        await pendingSave;
                        const item=getServiceItems(sid).find(i=>i.id===id);
                        item.song_id=null;item.version_id=null;item.song_version_id=null;item.raw_title=song.title;
                        resolveExistingPraiseSongForServiceInputAfterCatalogLoad=async()=>song;
                        check(await resolveServiceSongSelectionBeforeSave(sid,index),'title did not resolve');
                        check(JSON.stringify(identity())===before,'title resolution changed sibling slot identity');
                        await saveWorshipServiceElementPatch(service,id);
                      }
                      return 'PASS special-service outline: mode/form/note, picker, title resolution and reload retain authored order';
    }"""))
   finally:browser.close()
finally:server.shutdown()
