const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={console,document:{addEventListener(){}},localStorage:{getItem(){return null}},setTimeout,clearTimeout,URL,URLSearchParams,crypto:require('node:crypto').webcrypto};c.window=c;c.__mindexRuntimeStarted=true;c.location={search:'',hash:'',pathname:'/'};vm.createContext(c);
for(const f of ['mindex.constants.js','mindex.worship-model.js','mindex.worship-persistence.js','mindex.presenter.js','mindex.presenter-praise.js','mindex.presenter-media-state.js','mindex.presenter-controller.js','mindex.worship-input.js','mindex.worship-source.js','mindex.setlist-links.js','mindex.bulletin.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c,{filename:f});
c.assert=assert;
vm.runInContext(`
const sharedElement=worshipFreePrayerElement();
assert.equal(sharedElement.elementType,'title');assert.equal(sharedElement.config.slotKey,'prayer.meeting.free');
const freeServices=[{id:crypto.randomUUID(),type_id:'friday',date:'2026-10-30',title:'금요기도회'},{id:crypto.randomUUID(),type_id:'holy_week_dawn',date:'2026-11-02',title:'감사 특별새벽기도회'}];
const freeRows=freeServices.map(service=>buildWorshipServiceScaffold(service.id,service.type_id,{service}).elements.filter(e=>e.source_ref.slotKey==='prayer.meeting.free'));
assert.equal(freeRows[0].length,1);assert.equal(freeRows[1].length,1);
assert.equal(freeRows[0][0].element_type,freeRows[1][0].element_type);
assert.equal(freeRows[0][0].source_ref.label,'자율기도');assert.equal(freeRows[1][0].source_ref.label,'자율기도');
assert.equal(worshipFreePrayerAudioKey('fri'),'prayer.meeting.free');assert.equal(worshipFreePrayerAudioKey('holy_week_dawn'),'dawn.free');
const ordinaryDawn={...freeServices[1],title:'일반 특별새벽기도회'};
assert.equal(buildWorshipServiceScaffold(ordinaryDawn.id,ordinaryDawn.type_id,{service:ordinaryDawn}).elements.filter(e=>e.source_ref.slotKey==='prayer.meeting.free').length,0,'ordinary prayers changed');
const timing={version:1,audioUrl:'https://example.invalid/track.mp3',audioFingerprint:'audio-hash',duration:17.25,lyricsFingerprint:'lyrics-hash',starts:[0,3.125,null,12.875],enabled:true,photos:[{at:3.125,slideIndex:1,url:'https://example.invalid/photo.png',name:'사진'}]};
assert.deepEqual(JSON.parse(JSON.stringify(parseServiceItemMemo(serializeServiceItemMemo({audioTiming:timing})).audioTiming)),timing,'Timing-only memo must survive serialization');
for(const type of ['children','nursery','special']) {
 const service={id:crypto.randomUUID(),type_id:type,date:'2026-10-25'};
 state.services=[service];state.templateElementSuppressions.clear();
 const sectionId=crypto.randomUUID();
 const items=['직접 추가','찬양 3','찬양 1','봉헌기도'].map((label,index)=>normalizeServiceItem({id:crypto.randomUUID(),service_id:service.id,label,raw_title:'사용자 '+label,assignee:'담당 '+index,sort_order:index+1,_worshipSectionId:sectionId,_worshipSectionKey:'custom',_worshipSectionTitle:'사용자 순서',_worshipElementOrder:index+1,_worshipSectionTemplateModified:true,_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'praise',inputMode:'audio_praise',audioTiming:timing,formPreset:{forms:['V2','C','C','V1'],strength:'manual'},slides:['첫째 가사','둘째 가사']})},index));
 for(const inputMode of ['manual_praise','audio_praise']){
  const slides=['[간주]','[Int]','[interlude]','[Instrumental]','[INT]','[후주]','[간주]\\n가사','가사 [INT]'];
  const expected=[...Array(5).fill('[INT]'),...slides.slice(5)];
  const direct={...items[0],memo:serializeServiceItemMemo({elementType:'praise',inputMode,slides,audioTiming:timing})};
  const saved=buildWorshipPersistenceRows(service,[direct]).elements[0];
  assert.equal(saved.body,expected.join('\\n\\n'));
  assert.deepEqual(saved.config.bodySlideLengths,expected.map(s=>s.length));
  assert.deepEqual(JSON.parse(JSON.stringify(saved.config.audioTiming)),timing);
  const draft=['[[공연]]','[특송]','- 입력: '+inputMode,'- 가사 화면: [Int]','- 가사 화면: |','  [간주]','- 가사 화면: |','  [간주]','  가사','- 가사 화면: [후주]','- 제목: [간주]'].join('\\n');
  const normalized=serviceDocumentSourceTextForSnapshot({_worshipSourceTextDraft:draft});
  assert.equal(normalized,draft.replace('[Int]','[INT]').replace('[간주]','[INT]'));
  assert.equal(normalizeServiceInterludeDraft(normalized),normalized);
 }
 const before=JSON.stringify(items);
 const visible=projectWorshipServiceItemsFromTemplate(service,items);
 assert.equal(JSON.stringify(items),before,'Opening must not mutate source');
 assert.deepEqual(Array.from(visible,i=>i.id),Array.from(items,i=>i.id));
 const deleted={...items[1],memo:serializeServiceItemMemo({...parseServiceItemMemo(items[1].memo),templateSuppressed:true})};
 const opened=projectWorshipServiceItemsFromTemplate(service,[items[0],deleted,...items.slice(2)]);
 assert.ok(!opened.some(i=>i.id===deleted.id),'Stored deletion must stay hidden');
 assert.equal(projectWorshipServiceItemsFromTemplate(service,[]).length,0,'Deleted-all service must remain empty');
 const rows=buildWorshipPersistenceRows(service,items);
 const reopened=groupWorshipElements(rows.sections.slice().reverse(),rows.elements.slice().reverse())[service.id];
 assert.deepEqual(Array.from(reopened,i=>i.raw_title),Array.from(items,i=>i.raw_title));
 assert.deepEqual(Array.from(reopened,i=>i.assignee),Array.from(items,i=>i.assignee));
 for(const item of reopened) {
  const memo=parseServiceItemMemo(item.memo);
  assert.deepEqual(JSON.parse(JSON.stringify(memo.audioTiming)),timing);
  assert.equal(memo.formPreset.forms.join('-'),'V2-C-C-V1');
  assert.equal(memo.slides.join('|'),'첫째 가사|둘째 가사');
 }
}
const ordered=[{id:'news',label:'광고'},{id:'custom',label:'직접 추가'},{id:'song',label:'찬양 1'},{id:'sermon',label:'설교'}];
insertServiceItemInTemplateOrder(ordered,{id:'added',label:'찬양 2'},'children');
assert.equal(ordered.map(i=>i.id).join(','),'news,custom,song,added,sermon','Add within the existing section at its authored position');
console.log('PASS timing-only metadata; independent templates preserve custom order, inputs, deletion, forms, lyrics and audio timing');
`,c);

vm.runInContext(`
for (const mode of ['lyrics_db','score_db','children_audio','manual_praise','audio_praise']) {
 assert.equal(worshipDbInputModeForSave(mode),mode);
 const service={id:crypto.randomUUID(),type_id:'special',date:'2026-10-25'};
 const item=normalizeServiceItem({id:crypto.randomUUID(),service_id:service.id,label:'찬양',raw_title:'보존할 제목',memo:serializeServiceItemMemo({elementType:'praise',inputMode:mode,outputMode:mode==='score_db'?'score':'lyrics',slides:['보존할 가사']})});
 const persisted=buildWorshipPersistenceRows(service,[item],{},{},{elementTypedStateColumns:{inputMode:true,contentState:true}});
 assert.equal(persisted.elements[0].input_mode,mode,'concrete column at save');
 if(['lyrics_db','score_db'].includes(mode)){
  const fresh={...item,memo:serializeServiceItemMemo({elementType:'praise',inputMode:mode})};
  const first=buildWorshipPersistenceRows(service,[fresh],{},{},{elementTypedStateColumns:{inputMode:true,contentState:true}});
  const row=first.elements[0];
  assert.equal(row.config.outputMode,mode==='score_db'?'score':'lyrics');
  const reopened=groupWorshipElements(first.sections,first.elements)[service.id];
  const second=buildWorshipPersistenceRows(service,reopened,{[first.sections[0].id]:first.sections[0]},{[row.id]:row},
   {elementTypedStateColumns:{inputMode:true,contentState:true}});
  assert.equal(second.elements[0].config.outputMode,row.config.outputMode);
 }
 const restored=groupWorshipElements(persisted.sections,persisted.elements)[service.id][0];
 assert.equal(servicePraiseInputMode(restored,parseServiceItemMemo(restored.memo),service),mode);

 const legacy={element_type:'praise',input_mode:'praise_db',config:{inputMode:mode},content_state:{inputMode:mode}};
 assert.equal(canonicalWorshipElementInputMode(legacy),mode);
 const concrete={...legacy,input_mode:mode,config:{inputMode:'audio_praise',outputMode:'score'}};
 assert.equal(canonicalWorshipElementInputMode(concrete),mode,'column outranks stale details');
 const rows={sections:[],elements:[{...legacy,id:crypto.randomUUID()}]};
 sanitizeWorshipPersistenceRows(rows,{elementTypedStateColumns:{inputMode:true,contentState:true}});
 assert.equal(rows.elements[0].input_mode,mode);
}
for(const alias of ['score','music_score','sheet_music','악보']) assert.equal(canonicalWorshipElementInputMode({input_mode:'praise_db',config:{outputMode:alias}}),'score_db');
assert.equal(canonicalWorshipElementInputMode({input_mode:'praise_db'}),'lyrics_db');
console.log('PASS canonical modes, legacy read aliases, column precedence and sanitizer');
`,c);
vm.runInContext(`
{
  for(const label of ['찬양 1','가  나','Ｖerse １','가나다ABC','가','㈜','주님!','中文','a1','🌅','']) {
    assert.equal(compactSearchValue(label),Array.from(normalizeSearchValue(label)).filter(isSearchCharacter).join(''));
  }
  const row=(section,label,order=1)=>({_worshipSectionKey:section,label,_worshipElementOrder:order});
  const match=(target,rows,count=1)=>findTemplateProjectionMatchIndex(target,rows,
    new Set(rows.keys()),new Map([[templateProjectionSectionKey(target),count]]));
  const target=row('praise','찬양 1');
  const other=row('other','찬양 1');
  Object.defineProperty(other,'memo',{get(){throw Error('unrelated section parsed')}});
  assert.equal(match(target,[other,row('praise','다른 곡'),row('praise','찬양1',2)]),2);
  assert.equal(match(target,[row('praise','A',2),row('praise','B')]),1);
  assert.equal(match(target,[row('praise','A',2),row('praise','B',3)]),-1);
  assert.equal(match(target,[row('praise','A')],2),-1);
  assert.equal(match(row('sending','축도'),[row('benediction','주기도문')]),0);
  assert.equal(match(row('sermon','설교'),[row('sermon','인용 구절 1')]),-1);
  assert.equal(match(row('offering','봉헌기도'),[row('offering','봉헌찬양')]),-1);
  assert.equal(match(row('closing_visual','마무리'),[{...row('closing_hymn','폐회찬송'),song_id:'kept'}]),-1);
}
`,c);
console.log('PASS section-local matching, fallback priority and normalized labels');
vm.runInContext(`
{
  const svc={id:'pick-test',type_id:'wednesday',date:'2026-12-20'};
  const rows=[{id:'target',song_id:'chosen'},{id:'other',raw_title:'draft'}];
  state.services=[svc];
  state.selectedServiceId=svc.id;
  state.serviceItems[svc.id]=rows;
  const arm=()=>withServiceItemsScope(()=>{
    serviceItemsScopeCache.set(svc.id,{service:svc,projected:rows});
    rememberPickedProjection(svc,'target');
  });
  arm();
  assert.equal(dirtyModuleValue('service').items,rows);
  assert.equal(readPickedProjection(svc,'other'),null);
  assert.equal(readPickedProjection(svc,'target'),rows);
  assert.equal(readPickedProjection(svc),null,'receipt cannot use a consumed pick');
  arm();
  rows[1].raw_title='new draft';
  assert.equal(readPickedProjection(svc),null);
  arm();
  rows[0].song_id='newer';
  assert.equal(readPickedProjection(svc,'target'),null);
  arm();
  state.serviceItems[svc.id]=rows.slice();
  assert.equal(readPickedProjection(svc),null);
  state.serviceItems[svc.id]=rows;
  arm();
  state.selectedServiceId='another';
  assert.equal(readPickedProjection(svc),null);
  state.selectedServiceId=svc.id;
  arm();
  state.templateElementSuppressions.set('removed',{id:'removed',service_id:svc.id});
  assert.equal(readPickedProjection(svc),null);
  arm();
  setTimeout(()=>assert.equal(readPickedProjection(svc),null,'expired pick'),0);
}
`,c);
console.log('PASS one-use picker projection, in-place edits, replaced rows, tab and suppression guards');
vm.runInContext(`
{
  const service={id:'receipt-check',type_id:'wednesday',_worshipSourceRef:{no_gathering:false}};
  const rows=[{id:'praise',song_id:'selected'},{id:'next',raw_title:'unsaved'}];
  state.services=[service];state.selectedServiceId=service.id;state.serviceItems[service.id]=rows;
  const node={},button={closest:()=>node};
  const preview=()=>songPreviewProjections.set(node,{...pickerProjectionStamp(service,rows),index:0});
  preview();
  const stamp=withServiceItemsScope(()=>{
    reuseSongPreview(button,0);
    assert.equal(getServiceItems(service.id),rows);
    rememberPickedProjection(service,'praise');
    return takePickedProjectionStamp(service,'praise');
  });
  assert.ok(stamp);
  assert.equal(takePickedProjectionStamp(service,'praise'),null);
  withServiceItemsScope(()=>{
    reuseSongPreview(button,0);
    assert.ok(!serviceItemsScopeCache.has(service.id),'preview is single use');
  });
  service._worshipSourceRef[MINDEX_SERVICE_DOCUMENT_SOURCE_REF_KEY]={sourceText:'saved'};
  service._worshipSourceRef[MINDEX_SERVICE_DOCUMENT_HISTORY_SOURCE_REF_KEY]=[{}];
  assert.ok(pickerProjectionCurrent(stamp,service));
  service._worshipSourceRef.no_gathering=true;
  assert.ok(!pickerProjectionCurrent(stamp,service));
  service._worshipSourceRef.no_gathering=false;
  preview();
  rows[1].raw_title='typed in flight';
  assert.ok(!pickerProjectionCurrent(stamp,service));
  withServiceItemsScope(()=>{
    reuseSongPreview(button,0);
    assert.ok(!serviceItemsScopeCache.has(service.id),'edited preview must not seed click scope');
  });
  const next=pickerProjectionStamp(service,rows);
  rows[0].song_id='newer pick';
  assert.ok(!pickerProjectionCurrent(next,service));
}
`,c);
console.log('PASS search result reuse and live receipt guards for template, target and sibling changes');
