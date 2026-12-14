// Detached archive cards; revision scans never fetch lyrics, media or source documents.
(() => {
  if(isPresenterOutputRoute())return;
  let busy=false,edit=0,marks=null,markClient=null,markProject='',markArchive=null;
  for(const event of ['input','change','pointerdown','keydown'])document.addEventListener(event,()=>edit++,true);
  const context=()=>JSON.stringify([state.module,state.selectedServiceId,state.selectedServiceTypeId,state.worshipSetlistArchiveView,state.worshipSetlistArchiveYear,state.worshipSetlistArchiveMonth,state.search]);
  function blocked(){
    return !isSetlistArchiveView()||departmentRefreshBlocked()||hasDirtyChanges()||worshipSetlistLeaderDrafts.size
      ||!state.worshipSetlistArchive.loaded||state.worshipSetlistArchive.loading||state.worshipSetlistSongCatalog.status==='loading';
  }
  async function rows(client,table,select,filter=q=>q){
    const result=await fetchAllRows(()=>({async range(from,to){
      const response=await filter(client.from(table).select(select)).order('id').range(from,to);
      if(!response?.error&&!Array.isArray(response?.data))throw Error('Incomplete archive page');
      return response;
    }}));
    if(result.error)throw result.error;return result.data;
  }
  async function batches(client,table,select,column,ids,filter=q=>q){
    const all=[];
    for(let i=0;i<ids.length;i+=80)all.push(...await rows(client,table,select,q=>filter(q.in(column,ids.slice(i,i+80)))));
    return all;
  }
  // Keep the refresh lock until every started lane has settled.
  async function parallel(...reads){
    const results=await Promise.allSettled(reads);
    const failed=results.find(result=>result.status==='rejected');
    if(failed)throw failed.reason;
    return results.map(result=>result.value);
  }
  const index=rows=>new Map(rows.map(row=>[row.id,JSON.stringify(row)]));
  const changed=(current,previous)=>current.filter(row=>previous?.get(row.id)!==JSON.stringify(row)).map(row=>row.id);
  const sorted=value=>[...value].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
  async function refresh(){
    if(busy||blocked())return false;
    busy=true;
    const client=state.client,project=state.config.url,revision=edit,before=state.worshipSetlistArchive,beforeContext=context();
    const stale=()=>client!==state.client||project!==state.config.url||revision!==edit||before!==state.worshipSetlistArchive||beforeContext!==context()||blocked();
    try{
      // Three narrow scans recover missed edits/deletions without reloading all card payloads.
      const [serviceMarks,sourceMarks,candidateMarks]=await parallel(
        rows(client,'mindex_worship_services','id,save_revision'),
        rows(client,'mindex_worship_import_sources','id,updated_at',q=>q.not('service_date','is',null)),
        rows(client,'mindex_worship_import_candidates','id,import_source_id,updated_at',q=>q.eq('candidate_level','element')),
      );
      if(stale())return false;
      const previous=markClient===client&&markProject===project&&markArchive===before?marks:null;
      const serviceIds=new Set(serviceMarks.map(row=>row.id)),sourceIds=new Set(sourceMarks.map(row=>row.id));
      const changedServices=changed(serviceMarks,previous?.services);
      const changedSources=new Set(changed(sourceMarks,previous?.sources));
      const candidateIndex=index(candidateMarks);
      for(const row of candidateMarks){
        const old=previous?.candidates.get(row.id);
        if(old===candidateIndex.get(row.id))continue;
        changedSources.add(row.import_source_id);
        if(old)changedSources.add(JSON.parse(old).import_source_id);
      }
      if(previous)for(const [id,value] of previous.candidates)if(!candidateIndex.has(id))changedSources.add(JSON.parse(value).import_source_id);
      if(previous&&!before.error&&!changedServices.length&&!changedSources.size
        &&previous.services.size===serviceIds.size&&previous.sources.size===sourceIds.size)return true;
      const sourceBatch=[...changedSources].filter(id=>sourceIds.has(id));
      const [services,[sections,elements],[sources,candidates]]=await parallel(
        batches(client,'mindex_worship_services','id,service_type_id,service_date,title,service_alias,status,praise_leader,worship_leader,no_gathering:source_ref->no_gathering,no_gathering_reason:source_ref->>no_gathering_reason','id',changedServices),
        (async()=>{
          const sections=await batches(client,'mindex_worship_sections','id,service_id,sort_order,section_key,title','service_id',changedServices);
          const elements=await batches(client,'mindex_worship_elements',`id,section_id,sort_order,element_type,title,song_id,${state.singleSongCatalog ? "praise_record_id," : ""}label:source_ref->>label,template_suppressed:config->templateSuppressed,legacy_template_suppressed:config->template_suppressed,connectedPraise:config->connectedPraise,connected_praise:config->connected_praise,source_connectedPraise:source_ref->connectedPraise,source_connected_praise:source_ref->connected_praise`,'section_id',sections.map(row=>row.id),q=>q.eq('element_type','praise'));
          return [sections,elements];
        })(),
        (async()=>{
          const sources=await batches(client,'mindex_worship_import_sources',WORSHIP_IMPORT_SOURCE_LIST_SELECT,'id',sourceBatch);
          const candidates=await batches(client,'mindex_worship_import_candidates',WORSHIP_IMPORT_CANDIDATE_LIST_SELECT,'import_source_id',sourceBatch,q=>q.eq('candidate_level','element'));
          return [sources,candidates];
        })(),
      );
      if(stale())return false;
      // Recheck revisions after all dependent data has arrived.
      const [checked,checkedSources,checkedCandidates]=await parallel(
        batches(client,'mindex_worship_services','id,save_revision','id',changedServices),
        batches(client,'mindex_worship_import_sources','id,updated_at','id',sourceBatch),
        batches(client,'mindex_worship_import_candidates','id,import_source_id,updated_at','import_source_id',sourceBatch,q=>q.eq('candidate_level','element')),
      );
      const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
      const touched=new Set(changedServices);
      if(!same(checked,serviceMarks.filter(row=>touched.has(row.id))))throw Error('Archive service changed during read');
      const refreshed=new Set(sourceBatch);
      if(!same(checkedSources,sourceMarks.filter(row=>refreshed.has(row.id)))
        ||!same(checkedCandidates,candidateMarks.filter(row=>refreshed.has(row.import_source_id))))throw Error('Archive import changed during read');
      if(stale())return false;
      if(services.length!==changedServices.length||sources.length!==sourceBatch.length)throw Error('Archive membership changed during read');
      const old=before.live||{services:[],sections:[],elements:[]};
      const keptSections=old.sections.filter(row=>serviceIds.has(row.service_id)&&!touched.has(row.service_id));
      const keptSectionIds=new Set(keptSections.map(row=>row.id));
      const next={
        sources:sorted([...before.sources.filter(row=>sourceIds.has(row.id)&&!changedSources.has(row.id)),...sources]),
        candidates:sorted([...before.candidates.filter(row=>sourceIds.has(row.import_source_id)&&!changedSources.has(row.import_source_id)),...candidates]),
        live:{services:sorted([...old.services.filter(row=>serviceIds.has(row.id)&&!touched.has(row.id)),...services]),sections:sorted([...keptSections,...sections]),elements:sorted([...old.elements.filter(row=>keptSectionIds.has(row.section_id)),...elements])},
        loaded:true,loading:false,error:''
      };
      const comparable=archive=>JSON.stringify({sources:sorted(archive.sources),candidates:sorted(archive.candidates),live:Object.fromEntries(['services','sections','elements'].map(key=>[key,sorted(archive.live?.[key]||[])]))});
      if(before.error||comparable(before)!==comparable(next)){
        const viewport=captureDetailViewportSnapshot(),top=refs.songList?.scrollTop;
        state.worshipSetlistArchive=next;
        renderSongList();renderServiceSetlistArchiveDetail();restoreDetailViewportSnapshot(viewport);
        if(refs.songList&&top!=null)refs.songList.scrollTop=top;
      }
      marks={services:index(serviceMarks),sources:index(sourceMarks),candidates:candidateIndex};
      markClient=client;markProject=project;markArchive=state.worshipSetlistArchive;
      return true;
    }finally{busy=false;}
  }
  function reconcile(){if(!blocked())window.MINDEX_CONTENT_LIVE?.receive({id:createUuid(),project:state.config.url,kind:'setlist-archive',recordId:'all'});}
  let renderDeferred = false;

  function deferRender(background) {
    const active = document.activeElement;
    renderDeferred = background && refs.detailPane.contains(active)
      && active.matches("[data-setlist-leader-input], [data-setlist-default-leader], [data-setlist-default-type]");
    return renderDeferred;
  }

  document.addEventListener("focusout", event => {
    if (!renderDeferred || !refs.detailPane.contains(event.target)) return;
    // Controls inside the archive finish their own interaction before a redraw.
    if (refs.detailPane.contains(event.relatedTarget)) return;
    setTimeout(() => {
      if (renderDeferred && isSetlistArchiveView() && !refs.detailPane.contains(document.activeElement)) {
        renderServiceSetlistArchiveDetail();
      }
    }, 0);
  });

  window.MINDEX_ARCHIVE_LIVE={refresh,reconcile,deferRender};
})();
