async () => {
 const B=window.MindexBulletin,id='11111111-1111-4111-8111-111111111111';
 const aggregate={service:{id,service_type_id:'youth',service_date:'2026-11-29',title:'청소년부',worship_leader:'예배 인도',source_ref:{mindexServiceDocument:{sourceText:'STALE AUDIT'}}},sections:[],elements:[]};
 const add=(key,title,type,body,extra={})=>{const n=aggregate.sections.length+1,sid=`22222222-2222-4222-8222-${String(n).padStart(12,'0')}`,eid=`33333333-3333-4333-8333-${String(n).padStart(12,'0')}`;aggregate.sections.push({id:sid,service_id:id,section_key:key,title,sort_order:n});aggregate.elements.push({id:eid,section_id:sid,element_type:type,title:body,sort_order:1,...extra});};
 add('praise','찬양','praise','',{praise_record_id:'SONG-CONT-0001-0001',source_ref:{slotKey:'praise.1'}});
 const reference='요한복음 1:9; 마가복음 2:1–3';
 const books=[{code:'JHN',koreanName:'요한복음',chapterCount:21},{code:'MRK',koreanName:'마가복음',chapterCount:16}];
 state.scriptureBooks=[...state.scriptureBooks,...books.filter(book=>!state.scriptureBooks.some(row=>row.code===book.code))];
 add('scripture_reading','성경봉독','scripture_body',reference,{scripture_reference:'요한복음 1:9',
   config:{scriptureReferences:['요한복음 1:9','마가복음 2:1–3']},source_ref:{slotKey:'scripture.reading'}});
 add('sermon','설교','title','새 설교',{source_ref:{slotKey:'sermon.title'}});
 add('announcements','광고','body','STALE BODY',{body:'STALE BODY',person:'광고 담당',config:{announcementRegions:{welcome:'새 환영',news:'① 새 소식',footer:'새 안내'}},source_ref:{slotKey:'announcements.body',label:'청소년부 광고'}});
 const before=JSON.stringify(aggregate);window.linkFixture=aggregate;
 worshipAtomicClient=async()=>({read:async(sid,options)=>{if(options.adopt!==false)throw Error('adopt');return structuredClone(aggregate);}});
 loadBulletinReusableContent=async()=>[];
 window.MindexBulletin=Object.freeze({...B,readLinkedSongs:async()=>[{id:'SONG-CONT-0001-0001',title:'연결 찬양'}]});
 window.monthlySchedule={month:'2026-11',events:'22일 공통 일정',revision:1};
 state.client={from(table){return {select(){return this},eq(){return this},
   maybeSingle:async()=>{if(table!=='mindex_bulletin_monthly_schedules')throw Error('Unexpected scalar query');return {data:structuredClone(window.monthlySchedule),error:null}},
   in(){return this},gte(){return this},lte(){return this},order(){return this},then(resolve){return Promise.resolve({data:table==='mindex_worship_services'?[aggregate.service]:[],error:null}).then(resolve)}}}};
 state.serviceItems[id]=[{id:'draft',raw_title:'UNSAVED',memo:''}];state.dirty.service=true;
 const savedState=JSON.stringify({items:state.serviceItems,dirty:state.dirty,suppression:state.templateElementSuppressions});
 const source=await loadServiceBulletinSource(id,{});
 if(source.scripture!==reference||!source.order.some(row=>row.label==='성경봉독'&&row.content===reference))throw Error('Bulletin truncated semicolon scripture: '+source.scripture);
 if(JSON.stringify(aggregate)!==before)throw Error('aggregate mutation');
 if(JSON.stringify({items:state.serviceItems,dirty:state.dirty,suppression:state.templateElementSuppressions})!==savedState)throw Error('draft mutation');
 const records=[{id:'SONG-CONT-0001-0001',revision:1,metadata:{title:'연결 찬양'},content:{forms:[]},legacy:{songId:'44444444-4444-4444-8444-444444444444',versionId:'55555555-5555-4555-8555-555555555555'}}];
 state.singleSongCatalog=MindexSingleSong.createCatalog(records);
 const warmSource=await loadServiceBulletinSource(id,{});
 if(JSON.stringify(aggregate)!==before)throw Error('Warm catalog mutated aggregate');
 if(!warmSource.order.some(r=>r.content.includes('연결 찬양')))throw Error('Warm native praise link lost');
 const linkedData={aggregate:{...structuredClone(aggregate),revision:"1"},songs:{native:records,legacy:[]},
   scriptures:[],calendar:[],services:[aggregate.service],history:[],monthly:window.monthlySchedule};
 let monthlyChanged=false, praiseChanged=false;
 const readDelta=B.createSourceLoader({rpc:async (_name,{known})=>{
   const tokens=Object.fromEntries(Object.keys(linkedData).map(key=>[key,
     (key==="monthly"&&monthlyChanged)||(key==="songs"&&praiseChanged)?"2":"1"]));
   const changed=Object.fromEntries(Object.entries(linkedData).filter(([key])=>known[key]!==tokens[key]));
   if(changed.monthly&&monthlyChanged)changed.monthly={...linkedData.monthly,events:'새 일정',revision:2};
   if(changed.songs&&praiseChanged){
     const song=records[0];
     if(known.songRevisions[song.id]!==1)throw Error('Missing cached Praise revision');
     changed.songs={revisions:[[song.id,2]],legacy:[],native:[{...song,revision:2,metadata:{title:'제목이 바뀐 찬양'}}]};
   }
   return {data:{tokens,changed}};
 }},loadServiceBulletinSource);
 const comparable=value=>JSON.stringify({...value,loadedAt:undefined});
 if(comparable(await readDelta(id))!==comparable(warmSource))throw Error('Linked delta differs from full read');
 monthlyChanged=true;
 const updatedSchedule=await readDelta(id);
 if(updatedSchedule.monthlySchedule.events!=='새 일정'||JSON.stringify(updatedSchedule.order)!==JSON.stringify(warmSource.order))
   throw Error('Schedule-only delta modified linked order');
 praiseChanged=true;
 const updatedPraise=await readDelta(id);
 if(!updatedPraise.order.some(r=>r.content.includes('제목이 바뀐 찬양'))||updatedPraise.monthlySchedule.events!=='새 일정')
   throw Error('Praise-only delta failed to update the linked title or retain the schedule');
 const praise=aggregate.elements[0];delete praise.praise_record_id;
 praise.song_id=records[0].legacy.songId;praise.song_version_id=records[0].legacy.versionId;
 const legacyBefore=JSON.stringify(aggregate);
 const legacySource=await loadServiceBulletinSource(id,{});
 if(!legacySource.order.some(r=>r.content.includes('연결 찬양')))throw Error('Legacy praise link lost');
 if(JSON.stringify(aggregate)!==legacyBefore)throw Error('Legacy aggregate mutated');
 delete praise.song_id;delete praise.song_version_id;praise.praise_record_id=records[0].id;
 const doc={...B.normalizeSnapshot({settings:{design:'swiss-youth',theme:''},fields:{issue:'37',outline:'1. 직접 대지',news:'OLD NEWS',welcome:'OLD WELCOME',notices:'OLD FOOTER',sermonReference:'OLD REFERENCE',outlineTitle:'OLD TITLE'}}),source};
 const authored=JSON.stringify(doc.fields);
 for(const [k,v] of Object.entries({news:'① 새 소식',welcome:'새 환영',notices:'◈ 새 안내',sermonReference:reference,outlineTitle:'새 설교',issue:'37',outline:'1. 직접 대지'}))if(B.fieldValue(doc,k)!==v)throw Error(k+' mismatch: '+B.fieldValue(doc,k));
 if(!source.order.some(r=>r.content.includes('연결 찬양')))throw Error('Native praise link lost before catalog hydration');
 const order=source.order.map(r=>r.label);if(!order.includes('사도신경')&&!order.includes('신앙고백'))throw Error('Missing template creed: '+order);
 if(!order.includes('결단기도'))throw Error('Missing template response: '+order);
 if(source.order.find(r=>r.label==='주기도문')?.person.replace(/\s/g,'')!=='다같이')throw Error('Lords prayer assignee');
 aggregate.elements.find(e=>e.source_ref?.slotKey==='sermon.title').title='바뀐 설교';
 aggregate.elements.find(e=>e.config?.announcementRegions).config.announcementRegions.news='';
 doc.source=await loadServiceBulletinSource(id,{});
 if(B.fieldValue(doc,'outlineTitle')!=='바뀐 설교'||B.fieldValue(doc,'news')!=='')throw Error('Update/delete not followed');
 if(JSON.stringify(doc.fields)!==authored)throw Error('Authored fields changed');
 const proof=document.createElement('section');
 proof.id='servicePresenterControls';proof.dataset.serviceId=id;
 proof.innerHTML=`<div class="svc-board-subgroup-control-item" data-service-item-id="${doc.source.editTargets.announcements}"><textarea data-service-item-field="announcement_news"></textarea></div>`;
 document.body.append(proof);
 const navigate=openNewPageTab, oldModule=state.module, oldSelection=state.selectedServiceId, oldLiveIndex=state.presenter.index;
 let destination;
 openNewPageTab=async snapshot=>{destination=snapshot;state.module=snapshot.module;state.selectedServiceId=snapshot.selectedServiceId;};
 state.services=[normalizeWorshipService(aggregate.service)];
 try{
   await openBulletinWorshipItem(id,doc.source.editTargets.announcements,'announcements');
   if(destination?.module!=='presenter'||destination.selectedServiceId!==id||document.activeElement!==proof.querySelector('textarea')||state.presenter.index!==oldLiveIndex)
     throw Error('Bulletin link did not focus the exact editor without moving live output');
 }finally{openNewPageTab=navigate;state.module=oldModule;state.selectedServiceId=oldSelection;proof.remove();}
 const host=document.createElement('div');document.body.replaceChildren(host);
 const cache=new Map();window.MINDEX_SERVER_STORAGE={ready:true,getItem:(_,k)=>cache.get(k),keys:()=>[...cache.keys()],setItem:async(_,k,v)=>cache.set(k,v),queue:(_,k,v)=>{cache.set(k,v);return true}};
 window.linkDocuments=new Map();window.linkSource=doc.source;window.editNavigation=[];
 window.linkDocuments.set('same-month',{source:{department:'children',eventsMonth:'2026-11',monthlySchedule:structuredClone(monthlySchedule)}});
 window.linkDocuments.set('other-month',{source:{department:'young-adult',eventsMonth:'2026-12',monthlySchedule:{month:'2026-12',revision:1,events:'12월 원본'}}});
 window.linkEditor=B.mount(host,{currentLayouts:true,serviceId:id,scope:'linked-fixture',documents:linkDocuments,services:[{id,label:'청소년부'}],
   loadSource:async()=>({...structuredClone(window.linkSource),monthlySchedule:structuredClone(window.monthlySchedule)}),
   loadDraft:async()=>{
     const saved=B.storedValue(doc);
     saved.layout.design='youth-tov';
     saved.layout.frames=B.defaultFrames('youth-tov');
     return {revision:1,...saved};
   },saveDraft:async()=>{throw Error('Unexpected weekly write')},
   saveAnnouncement:async(sid,item,before,value)=>{
     if(sid!==id||item!==linkSource.editTargets.announcements||before!==linkSource.news)throw Error('wrong announcement target');
     if(!window.allowNews)throw Error('광고 충돌');
     return linkSource.news=value;
   },
   onEditWorship:(...target)=>window.editNavigation.push(target),
   saveMonthlySchedule:async(month,events,revision)=>{
     if(month!==window.monthlySchedule.month||revision!==window.monthlySchedule.revision)throw Error('공통 일정이 변경되었습니다.');
     return window.monthlySchedule={month,events,revision:revision+1};
   }});
 return {order,pass:true};
}
