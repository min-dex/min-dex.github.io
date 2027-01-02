const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={console,document:{addEventListener(){}},localStorage:{getItem(){return null}},setTimeout,clearTimeout,URL,URLSearchParams,crypto:require('node:crypto').webcrypto};c.window=c;c.__mindexRuntimeStarted=true;c.location={search:'',hash:'',pathname:'/'};vm.createContext(c);
for(const f of ['mindex.constants.js','mindex.worship-model.js','mindex.worship-persistence.js','mindex.presenter.js','mindex.presenter-praise.js','mindex.presenter-board.js','mindex.presenter-media-state.js','mindex.keynote-html.js','mindex.presenter-controller.js','mindex.worship-input.js','mindex.worship-source.js','mindex.worship-week.js','mindex.setlist-links.js','mindex.bulletin.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c,{filename:f});
c.assert=assert;
vm.runInContext(`
const target='a9208dff-ed16-408d-836f-c43160fa3cbc',source='10000000-0000-4000-8000-000000000001';
const replaced={id:source,type_id:'friday',date:'2026-11-13',alias:'다니엘기도회 대체 · 정규 집회 없음',_worshipSourceRef:{no_gathering:true,replacement_service_id:target}};
state.services=[replaced,{id:target,type_id:'special',date:'2026-11-01',alias:'다니엘기도회'}];state.serviceItems={[source]:[],[target]:[]};
for (const [date,start] of [['2026-12-30','19:10'],['2027-01-06','19:30'],['2027-01-13','19:30']]) {
 const row={type_id:'wednesday',date};
 assert.equal(worshipServiceTimeRange(row,SERVICE_TIME_WINDOWS.wednesday).start,start);
 assert.equal(worshipServiceTimeRange({service_type_id:'wed',service_date:date},SERVICE_TIME_WINDOWS.wednesday).start,start);
 assert.equal(serviceTimeWindow(row).end.getHours(),20);
 assert.equal(serviceTimeWindow(row).end.getMinutes(),30);
 assert.equal(serviceStartSortMinutes({...row,_worshipSourceRef:{start_time:'18:00'}}),1080);
}
const janWed=autoUpcomingPublicServiceTargets(new Date(2027,0,4,12)).find(t=>t.typeId==='wednesday');
assert.equal(janWed.date,'2027-01-06');
assert.equal(janWed.sourceRef.start_time,'19:30');
const regularFriday = {type_id:'friday', date:'2027-01-15'};
assert.equal(presenterServiceUsesChromakey(regularFriday),true);
assert.equal(presenterServiceUsesChromakey({service_type_id:'fri',service_date:'2027-12-31'}),true);
assert.equal(servicePreparationDefaultRoleForService('',regularFriday),'waiting_loop');
assert.equal(presenterServiceUsesChromakey({...regularFriday,date:'2026-12-18'}),false);
for (const [type_id,alias,date] of [
 ['monthly','온세대 월삭예배','2027-01-08'], ['friday','삼삼오오예배','2027-01-15'],
 ['friday','구역연합예배','2027-01-22'], ['friday','문화예배','2027-02-12'],
 ['월삭예배','','2028-01-07'], ['금요기도회','','2028-01-21']
]) {
 const row={type_id,alias,date};
 assert.equal(worshipServiceOutputContext(row),'chromakey');
 assert.equal(presenterServiceUsesChromakey(row),true);
 assert.equal(presenterServiceUsesChromakey({service_type_id:type_id,service_alias:alias,service_date:date}),true);
 assert.equal(presenterServiceUsesChromakey({...row,_worshipSourceRef:{presenter_output_context:'clean'}}),false);
 assert.equal(worshipServiceOutputContext({...row,date:'2026-12-18'}),'');
}
assert.equal(worshipServiceOutputContext({type_id:'special',date:'2027-01-15',source_ref:{friday_variant:'3355'}}),'chromakey');
assert.equal(worshipServiceOutputContext({type_id:'special',date:'2027-01-15',title:'문화예배 안내'}),'');
assert.equal(worshipServiceOutputContext({type_id:'sunday-first',date:'2027-01-03'}),'');
assert.equal(presenterServiceUsesChromakey({...regularFriday,date:'2026-12-18',alias:'삼삼오오예배'}),false);
assert.equal(presenterServiceUsesChromakey({...regularFriday,source_ref:{presenter_output_context:'clean'}}),false);
assert.equal(autoFridayServiceTarget('2027-01-01'),null);
assert.ok(!autoUpcomingPublicServiceTargets(new Date(2026,11,28,12)).some(t=>t.date==='2027-01-01'));
assert.equal(autoFridayServiceTarget('2027-01-08').typeId,'friday');
const savedTypes=state.serviceTypes;
const fridayRule={from:'2028-01-01',weeks:['monthly','regular','regular','regular','regular'],dates:{'2028-01-07':'skip','2028-01-14':'3355'}};
state.serviceTypes=[normalizeWorshipServiceType({id:'fri',config:{fridayScheduleV1:fridayRule}})];
assert.equal(autoFridayServiceTarget('2028-01-07'),null);
assert.equal(autoFridayServiceTarget('2028-01-14').sourceRef.friday_variant,'3355');
assert.equal(autoFridayServiceTarget('2028-02-04').typeId,'monthly');
assert.equal(autoFridayServiceTarget('2027-01-08').typeId,'friday');
assert.throws(()=>{fridayRule.dates['2028-01-08']='skip';autoFridayServiceTarget('2028-01-07')},/INVALID_FRIDAY_SCHEDULE/);
state.serviceTypes=[
 ['fri',{displayName:'금요오픈예배'}],
 ['wed',{displayName:'수요기도회',firstWeekAlias:'온세대 월삭예배'}],
 ['young_adult',{from:'2027-01-10',displayName:'주일예배 [4부] · 청년부',output:'chromakey'}],
 ['sunday-afternoon',{auto:false}],
].map(([id,fields])=>normalizeWorshipServiceType({id,config:{worshipPlansV1:[{from:'2027-01-01',...fields}]}}));
const previousAliasSupport=state.serviceAliasSupported;
state.serviceAliasSupported=true;
assert.equal(autoWorshipServicePayload({typeId:'wednesday',date:'2027-02-03'}).service_alias,'온세대 월삭예배');
assert.equal(autoWorshipServicePayload({typeId:'wednesday',date:'2027-02-10'}).service_alias,'');
assert.equal(serviceDisplayTypeName({type_id:'wednesday',date:'2027-02-10'}),'수요기도회');
assert.equal(worshipPlanAllowsTarget({typeId:'sunday-afternoon',date:'2027-01-10'}),false);
assert.equal(worshipServiceOutputContext({type_id:'young-adult',date:'2027-01-03'}),'');
assert.equal(worshipServiceOutputContext({type_id:'young-adult',date:'2027-01-10'}),'chromakey');
assert.equal(normalizeWorshipService({service_type_id:'monthly',service_date:'2027-01-08',source_ref:{friday_variant:'district-union'}}).type_id,'friday');
const weekdayTypes=state.serviceTypes;
const previewNames=new Map([['wednesday','수요예배'],['friday','금요기도회']]);
previewNames.previewTypes=new Map(weekdayTypes.map(t=>[t.id,t]));
for(const names of [undefined,previewNames]){
 state.serviceTypes=names?[]:weekdayTypes;
 for(const [id,date,alias,title] of [['wed','2027-01-06','온세대 월삭예배','수요기도회'],['monthly','2027-01-08','구역장파송예배','금요오픈예배']]){
  const row=normalizeWorshipService({service_type_id:id,service_date:date,service_alias:alias,source_ref:id==='monthly'?{friday_variant:'district-union'}:{}});
  assert.deepEqual(serviceUpcomingNavigationDetails(row,names),{title,alias});
 }
}
state.serviceAliasSupported=previousAliasSupport;
state.serviceTypes=savedTypes;
assert.equal(serviceStartSortMinutes({type_id:'wednesday',date:'2027-12-29'}),1170);
const christmasTargets=autoUpcomingPublicServiceTargets(new Date(2026,11,21,12)).filter(t=>t.date==='2026-12-25');
assert.equal(christmasTargets.length,1);
const christmas=christmasTargets[0];
assert.equal(christmas.typeId,'special');
const meeting={id:target,type_id:'special',date:christmas.date,alias:christmas.alias,_worshipSourceRef:christmas.sourceRef};
assert.equal(serviceStartSortMinutes(meeting),630);
assert.ok(worshipServiceMatchesAutoTarget(meeting,christmas));
assert.ok(!worshipServiceMatchesAutoTarget({...meeting,alias:'다른 예배'},christmas));
assert.ok(renderServiceDateCard(meeting).includes('성탄예배'));
const marker={...replaced,date:meeting.date,alias:'성탄예배 대체 · 정규 집회 없음'};
state.services=[marker,meeting];
assert.equal(getUpcomingServiceShortcuts('2026-12-20').map(s=>s.id).join(),target);
assert.equal(getHomeSidebarRecentServiceShortcuts(new Date(2026,11,20)).map(s=>s.id).join(),target);
assert.equal(getServicesByType('friday').length,0);
assert.equal(getRecentServiceShortcuts().length,1);
assert.equal(serviceUpcomingNavigationDetails(meeting).title,'성탄예배');
assert.equal(resolveServiceNavigationId(source),target);
assert.equal(state.services.length,2);
state.services=[marker];
assert.equal(serviceUpcomingDisplayServices(state.services).length,1);
state.services=[replaced,{...meeting,date:'2026-11-01'}];
assert.equal(serviceUpcomingDisplayServices(state.services).length,2);
const before=JSON.stringify(replaced);
assert.equal(worshipReplacementServiceId(replaced),target);
assert.equal(resolveServiceNavigationId(source),target);
assert.equal(serviceIsNoGathering(replaced),true,'Linking must preserve no-gathering semantics');
for(const render of [renderServiceDateCard,renderServiceWeekCard,renderServiceSidebarCard]) {
 const card=render(replaced);assert.ok(card.includes('data-service-id="'+target+'"'));assert.ok(!card.includes('disabled aria-disabled'));
 const original={...replaced,_worshipSourceRef:{no_gathering:true}};assert.ok(render(original).includes('disabled aria-disabled'));
}
assert.equal(JSON.stringify(replaced),before);
assert.equal(worshipReplacementServiceId({...replaced,_worshipSourceRef:{replacement_service_id:source}}),'');
assert.equal(worshipReplacementServiceId({...replaced,_worshipSourceRef:{replacement_service_id:'javascript:alert(1)'}}),'');
const raw={id:source,service_type_id:'fri',service_date:'2026-11-13',service_alias:replaced.alias,no_gathering:true,replacement_service_id:target};
const week=MindexWorshipWeek.build([], [raw]);assert.equal(week[0].entries[0].source.replacement_service_id,target);
const entry=week[0].entries[0];const html=renderWorshipWeekStatus(entry);assert.ok(html.includes('data-setlist-open-service="'+target+'"'));
// Wednesday links use the same fallback and explicit links always outrank earlier targets.
const day='2026-11-04',late={id:'10000000-0000-4000-8000-000000000010',type_id:'special',date:day,alias:'다니엘기도회',_worshipSourceRef:{start_time:'20:00'}},early={...late,id:'10000000-0000-4000-8000-000000000011',_worshipSourceRef:{start_time:'19:00'}};
const wed={...replaced,type_id:'wednesday',date:day,_worshipSourceRef:{no_gathering:true}};
state.services=[wed,late,early];assert.equal(serviceNavigationTargetId(wed),early.id);
assert.equal(serviceNavigationTargetId({...wed,_worshipSourceRef:{no_gathering:true,replacement_service_id:late.id}}),late.id);
assert.equal(serviceStartSortMinutes({type_id:'holy-week-dawn'}),300);
assert.equal(serviceStartSortMinutes({type_id:'holy-week-dawn',title:'고난주간 특별새벽기도회'}),290);
const dawn={id:crypto.randomUUID(),type_id:'holy-week-dawn',title:'감사 특별새벽기도회',date:'2026-11-02'};
assert.equal(serviceStartSortMinutes(dawn),295);
assert.equal(serviceStartSortMinutes({...dawn,_worshipSourceRef:{start_time:'04:40'}}),280);
const steps=serviceOrderTemplate(dawn.type_id,{service:dawn}).filter(s=>s.sectionKey!=='ready'&&s.sectionKey!=='closing_visual');
assert.equal(steps.map(s=>s.label).join('|'),'찬양|대표기도|특별찬양|광고|성경봉독|설교|자율기도');
const authored=[1,2].map(n=>normalizeServiceItem({id:crypto.randomUUID(),service_id:dawn.id,label:'찬양 '+n,raw_title:'작성된 찬양 '+n,_worshipSectionKey:'praise',_worshipSectionId:'10000000-0000-4000-8000-000000000020',_worshipSectionTitle:'찬양',_worshipElementOrder:n,_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'praise',inputMode:'audio_praise',slides:['사용자 가사 '+n],formPreset:{forms:['V2','C','C'],strength:'manual'}})},n-1));
state.services=[dawn];const authoredBefore=JSON.stringify(authored),visible=projectWorshipServiceItemsFromTemplate(dawn,authored);
assert.equal(JSON.stringify(authored),authoredBefore,'Default order must not rewrite authored praise');
for(const item of authored){const restored=visible.find(x=>x.id===item.id);assert.ok(restored);assert.equal(restored.raw_title,item.raw_title);assert.equal(restored.memo,item.memo);}
const sermon=steps.find(s=>s.sectionKey==='sermon');assert.ok(sermon.elements.some(e=>e.label==='인용 구절'&&!e.default_text));
const common={id:crypto.randomUUID(),service_id:target,label:'공동기도',raw_title:'공동기도',_worshipSectionKey:'corporate_prayer',_worshipSectionId:crypto.randomUUID(),_worshipSectionTitle:'공동기도',_worshipElementTemplateModified:true,memo:serializeServiceItemMemo({elementType:'image',inputMode:'asset',asset:{kind:'image',name:'다니엘기도회 공동기도.png',url:'./assets/presenter/daniel-common-prayer-template-7473226f8525.png'}})};
const deck=presenterElementSlideFromMemoCore(common,{},0,parseServiceItemMemo(common.memo),'공동기도');
assert.equal(deck.type,'image');assert.equal(deck.label,'공동기도');assert.ok(deck.imageSrc.includes('daniel-common-prayer-template-'));
assert.ok(SERVICE_SLOT_MUSIC['dawn.free'].source.endsWith('9778d2abaf3d.mp3'));
assert.ok(SERVICE_SLOT_MUSIC['prayer.meeting.free'].source.endsWith('9778d2abaf3d.mp3'));
assert.ok(SERVICE_SLOT_MUSIC['prayer.meeting.2026'].source.includes('friday-free-prayer.m4a'));
assert.equal(worshipFreePrayerAudioKey({type_id:'friday',date:'2026-11-26'}),'prayer.meeting.2026');
assert.equal(worshipFreePrayerAudioKey({type_id:'friday',date:'2026-11-27'}),'prayer.meeting.free');
assert.equal(worshipFreePrayerAudioKey({type_id:'friday',date:'2026-11-27',_worshipSourceRef:{free_prayer_audio_key:'prayer.meeting.2026'}}),'prayer.meeting.2026');
// Only an explicitly reviewed duplicate is projected away; original rows stay intact.
const fri={id:'10000000-0000-4000-8000-000000000098',type_id:'friday',date:'2026-11-06',alias:'온세대 월삭예배',_worshipSourceRef:{created_from:'mindex_template'}};
const monthly={id:'10000000-0000-4000-8000-000000000099',type_id:'monthly',date:fri.date,alias:fri.alias,_worshipSourceRef:{navigation_duplicate_of:fri.id}};
state.services=[fri,monthly];const originalPair=JSON.stringify(state.services);
assert.equal(serviceUpcomingDisplayServices(state.services).length,1);assert.equal(serviceUpcomingDisplayServices(state.services)[0].id,fri.id);
assert.equal(getHomeNextService(new Date('2026-11-06T12:00:00')).id,fri.id);
assert.equal(JSON.stringify(state.services),originalPair);
for(const changed of [{...monthly,alias:'다른 예배'},{...monthly,date:'2026-11-07'},{...monthly,_worshipSourceRef:{...monthly._worshipSourceRef,start_time:'19:00'}},{...monthly,_worshipSourceRef:{navigation_duplicate_of:'missing'}},{...monthly,_worshipSourceRef:{}}]){
 state.services=[fri,changed];assert.equal(serviceUpcomingDisplayServices(state.services).length,2,'A distinct or unreviewed service must remain visible');
}
assert.equal(manualWorshipServiceType('friday',fri.date,fri.alias),'monthly');
assert.equal(manualWorshipServiceType('friday',fri.date,'별도 금요기도회'),'friday');
assert.equal(manualWorshipServiceType('friday','2026-11-13',fri.alias),'friday');
const actualMonthly={...monthly,_worshipSourceRef:{}};
const duplicateFriday={...fri,_worshipSourceRef:{...fri._worshipSourceRef,navigation_duplicate_of:actualMonthly.id}};
state.services=[duplicateFriday,actualMonthly];
assert.ok(manualWorshipServiceCreation({type_id:'friday',date:fri.date,alias:fri.alias}).error);
assert.equal(manualWorshipServiceCreation({type_id:'friday',date:fri.date,alias:'별도 금요기도회'}).typeId,'friday');
const reviewedPair=JSON.stringify(state.services);
const monthlyResults=getGlobalServiceResults(normalizeSearchValue('온세대 월삭예배'));
assert.deepEqual(monthlyResults.map(service=>service.id),[actualMonthly.id]);
assert.ok(renderGlobalServiceResult(monthlyResults[0]).includes('data-global-service-id="'+actualMonthly.id+'"'));
assert.equal(JSON.stringify(state.services),reviewedPair);
state.services=[fri,actualMonthly];
assert.equal(getGlobalServiceResults(normalizeSearchValue('온세대 월삭예배')).length,2);
state.services=[fri];assert.equal(worshipServiceExistsForTarget({typeId:'monthly',date:fri.date,alias:fri.alias}),true);
assert.equal(worshipServiceExistsForTarget({typeId:'monthly',date:fri.date,alias:'다른 월삭예배'}),false);
assert.equal(worshipServiceExistsForTarget({typeId:'monthly',date:fri.date,alias:''}),false);
state.services=[{...fri,_worshipSourceRef:{start_time:'05:00'}}];assert.equal(worshipServiceExistsForTarget({typeId:'monthly',date:fri.date,alias:fri.alias}),false);
console.log('PASS linked replacements preserve absence, route all three card layouts and setlist status to the actual service');
`,c);

assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync('assets/presenter/dawn-free-prayer-9778d2abaf3d.mp3')).digest('hex'),'9778d2abaf3df2c51efce27790724efa36dde5286b5e320b2c2fd3b07b1f878f','Restored dawn audio must match the verified candidate');

// Keep the formerly published immutable URL for explicitly authored attachments.
// Retired pre-2026-11-09 variants must not return; the AR2/MR1 file is the new default.
const dawnAssets=fs.readdirSync('assets/presenter').filter(name=>/^dawn-free-prayer.*\.mp3$/.test(name));
assert.deepEqual(dawnAssets.sort(),['dawn-free-prayer-9778d2abaf3d.mp3','dawn-free-prayer-9b788b6e16dd.mp3'].sort());
assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync('assets/presenter/dawn-free-prayer-9b788b6e16dd.mp3')).digest('hex'),'9b788b6e16ddab6ef50f8bf6b8917fa798cdb5fd283e30707a7c290b30dfc150','Published attachments remain byte-identical');
assert.equal(fs.statSync('assets/presenter/dawn-free-prayer-9778d2abaf3d.mp3').size,92675129);

const mr=fs.readFileSync('assets/presenter/dawn-bgm-5efc56784907.mp3');
assert.equal(mr.length,68302166);
assert.equal(require('node:crypto').createHash('sha256').update(mr).digest('hex'),'5efc567849076646805a5d2b02589c3da1c0797c4b4aa5160675fa9f42e3711d');
