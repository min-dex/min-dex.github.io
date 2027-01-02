const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={console,document:{addEventListener(){}},localStorage:{getItem(){return null}},setTimeout,clearTimeout,URL,URLSearchParams,crypto:require('node:crypto').webcrypto};c.window=c;c.__mindexRuntimeStarted=true;c.location={search:'',hash:'',pathname:'/'};vm.createContext(c);
for(const f of ['mindex.constants.js','mindex.single-song.js','mindex.worship-model.js','mindex.worship-persistence.js','mindex.keynote-html.js','mindex.presenter.js','mindex.presenter-praise.js','mindex.presenter-board.js','mindex.presenter-media-state.js','mindex.presenter-controller.js','mindex.worship-input.js','mindex.worship-source.js','mindex.setlist-links.js','mindex.inline-text.js','mindex.bulletin.js','mindex.praise-storage.js','app.js'])vm.runInContext(fs.readFileSync(f,'utf8'),c,{filename:f});
c.assert=assert;
vm.runInContext(`
const service={id:'children-template-fixture',type_id:'children',date:'2026-10-25'};
state.services=[service];
const steps=serviceOrderTemplate('children',{service});
assert.deepEqual(Array.from(steps,s=>s.label),['준비','사도신경','찬양','예배의 부름','성경봉독','설교','결단','봉헌','나래파송','주기도문','광고','교제']);
const rows=buildWorshipServiceScaffold(service.id,'children',{service});
const fellowship=rows.sections.find(s=>s.section_key==='fellowship');
assert.equal(fellowship.title,'교제');
assert.deepEqual(Array.from(rows.elements.filter(e=>e.section_id===fellowship.id),e=>e.source_ref.label),['반별 모임']);
assert.equal(JSON.stringify(childrenWorshipTemplate().find(s=>s.sectionKey==='fellowship')),JSON.stringify(youthWorshipTemplate().find(s=>s.sectionKey==='fellowship')));
assert.equal(youngAdultWorshipTemplate().find(s=>s.sectionKey==='fellowship').elements[0].label,'셀 모임');
const priorYoungAdult=serviceOrderTemplate('young-adult',{service:{id:'young-adult-prior',type_id:'young-adult',date:'2026-11-22'}});
const revisedYoungAdult=serviceOrderTemplate('young-adult',{service:{id:'young-adult-revised',type_id:'young-adult',date:'2026-11-29'}});
const praiseDefaults=(steps)=>Array.from(steps.flatMap(step=>step.elements||[]).filter(element=>['봉헌찬양','파송찬양'].includes(element.label)),element=>({label:element.label,title:element.defaultSong?.title||'',forms:element.formPreset?.forms||[]}));
assert.deepEqual(praiseDefaults(priorYoungAdult),[
 {label:'봉헌찬양',title:'임재',forms:['V','C']},
 {label:'파송찬양',title:'피난처 되시는 주 예수',forms:['V','C1','C2']},
]);
assert.deepEqual(praiseDefaults(revisedYoungAdult),[
 {label:'봉헌찬양',title:'옥합을 깨뜨려',forms:['V','C1']},
 {label:'파송찬양',title:'주의 진리 위해 십자가 군기',forms:['V1','V2','C','V3','V4','C','C']},
]);
assert.equal(resolvePublicWorshipTemplateVersion('young-adult',{service:{type_id:'young-adult',date:'2026-11-22'}}).version,PUBLIC_WORSHIP_TEMPLATE_VERSION);
assert.equal(resolvePublicWorshipTemplateVersion('young-adult',{service:{type_id:'young-adult',date:'2026-11-29'}}).version,'2026-q4-young-adult-praise');
const songsBefore=state.songs;
state.songs=[];
const titleOnlyRows=buildWorshipServiceScaffold('young-adult-title-only','young-adult',{service:{id:'young-adult-title-only',type_id:'young-adult',date:'2026-11-29'}});
const titleOnlyOffering=titleOnlyRows.elements.find(element=>element.source_ref.label==='봉헌찬양');
assert.equal(titleOnlyOffering.title,'옥합을 깨뜨려');
assert.equal(titleOnlyOffering.song_id,null);
assert.equal(titleOnlyOffering.song_version_id,null);
assert.deepEqual(Array.from(titleOnlyOffering.config?.formPreset?.forms||[]),[]);
state.songs=[
 {id:'offering-song',title:'옥합을 깨뜨려',versions:[{id:'offering-version',name:'D',_worshipVersionPersisted:true}]},
 {id:'sending-song',title:'주의 진리 위해 십자가 군기',versions:[{id:'sending-version',name:'G',_worshipVersionPersisted:true}]},
];
const revisedRows=buildWorshipServiceScaffold('young-adult-revised','young-adult',{service:{id:'young-adult-revised',type_id:'young-adult',date:'2026-11-29'}});
state.services.push({id:'young-adult-revised',type_id:'young-adult',date:'2026-11-29'});
const revisedItems=groupWorshipElements(revisedRows.sections,revisedRows.elements)['young-adult-revised'];
const revisedPraiseRows=Array.from(revisedRows.elements.filter(element=>['봉헌찬양','파송찬양'].includes(element.source_ref.label)),element=>({label:element.source_ref.label,songId:element.song_id,versionId:element.song_version_id,forms:serviceItemTemplateFormDefaults(revisedItems.find(item=>item.id===element.id)).formPreset?.forms||[]}));
assert.deepEqual(revisedPraiseRows,[
 {label:'봉헌찬양',songId:'offering-song',versionId:'offering-version',forms:['V','C1']},
 {label:'파송찬양',songId:'sending-song',versionId:'sending-version',forms:['V1','V2','C','V3','V4','C','C']},
]);
assert.equal(serviceItemTemplateFormDefaults({...revisedItems.find(item=>item.label==='봉헌찬양'),song_id:'sending-song'}).formPreset,undefined);
state.services.pop();
state.songs=songsBefore;
const praise=rows.sections.find(s=>s.section_key==='praise');
assert.equal(rows.elements.filter(e=>e.section_id===praise.id).length,4);
const offering=rows.sections.find(s=>s.section_key==='offering');
assert.deepEqual(Array.from(rows.elements.filter(e=>e.section_id===offering.id),e=>e.source_ref.label),['봉헌찬양','봉헌기도']);
const movedOffering=groupWorshipElements(rows.sections,rows.elements)[service.id]
  .filter(item=>item._worshipSectionKey==='offering').reverse()
  .map((item,i)=>({...item,_worshipElementTemplateModified:true,_worshipElementOrder:i+1}));
assert.deepEqual(Array.from(normalizeServiceItemsForTemplateHierarchy(service,movedOffering),item=>item.label),
  ['봉헌기도','봉헌찬양'],'explicit element order must override the default');
const announcement=rows.elements.find(e=>e.source_ref.label==='광고');
assert.ok(!announcement.person);
assert.ok(rows.elements.every(element => element.person !== '인도자'));
assert.match(announcement.body||announcement.title||'',/오늘도 어린이부 예배에 오신 여러분을 환영하고 축복합니다/);
const sermon=rows.elements.find(e=>e.source_ref.label==='설교');
assert.equal(sermon.element_type,'title_person');
const opening=rows.elements.find(e=>e.source_ref.label==='예배의 부름');
assert.equal(opening.element_type,'body');
assert.match(opening.config.slides.join('\\n'),/꿈꾸는 어린이부 여러분,/);
assert.match(opening.config.slides.join('\\n'),/하나님을 예배합니다\\./);
const openingItem=groupWorshipElements(rows.sections,rows.elements)[service.id].find(i=>i.label==='예배의 부름');
const openingBefore=JSON.stringify(openingItem);
assert.equal(presenterServiceInputIsStatic(openingItem),false);
assert.equal(presenterServiceInputHasEditableField(openingItem,service),true);
assert.equal(presenterServiceInputItem(openingItem,service).mode,'text');
assert.equal(presenterServiceTextInputSpec(openingItem,serviceItemEditorModel(openingItem,{service}),parseServiceItemMemo(openingItem.memo)).needsTitle,false);
for(const type_id of ['children','youth','young-adult','sunday-main']) {
 const svc={...service,type_id};
 for(const label of ['예배의 부름']) {
  assert.equal(serviceItemEditableAssigneeValue({...openingItem,label,assignee:''},svc),label==='예배의 부름'?'인도자':type_id==='youth'?'허호범 선생님':type_id==='young-adult'?'박지훈 서기':'인도자');
  assert.equal(serviceItemEditableAssigneeValue({...openingItem,label,assignee:'직접 담당'},svc),'직접 담당');
 }
}
for(const [date,expected] of [['2026-11-29','박지훈 서기'],['2026-12-06','인도자'],['2026-12-13','인도자'],['2027-01-03','인도자']]) {
 const svc={...service,type_id:'young-adult',date};
 assert.equal(worshipAnnouncementDefaultAssignee(svc),expected);
 assert.equal(serviceItemEditableAssigneeValue({...openingItem,label:'광고',assignee:'직접 지정'},svc),'직접 지정');
 assert.equal(serviceItemDefaultAssignee({...openingItem,label:'예배의 부름'},svc),'인도자');
}
assert.equal(JSON.stringify(openingItem),openingBefore,'Assignee editing model preserves liturgical body');
const originalServices=state.services;
state.services=['young-adult','children','youth'].flatMap(type_id=>['2026-12-06','2026-11-29'].map(date=>({id:type_id+date,type_id,date})));
assert.deepEqual(Array.from(getBulletinSidebarServices(),s=>s.id),['children2026-12-06','youth2026-12-06','young-adult2026-12-06','children2026-11-29','youth2026-11-29','young-adult2026-11-29']);
state.services=originalServices;
const response=rows.sections.find(s=>s.section_key==='response_song');
assert.equal(response.title,'결단');
assert.equal(rows.elements.find(e=>e.section_id===response.id).source_ref.label,'결단기도');
const confession=rows.elements.find(e=>e.source_ref.label==='공동체고백');
assert.equal(confession.element_type,'body');
assert.equal(rows.sections.find(s=>s.id===confession.section_id).title,'나래파송');
assert.equal(confession.source_ref.label,'공동체고백');
for(const key of ['creed','community_confession','lords_prayer']) {
 const section=rows.sections.find(row=>row.section_key===key);
 for(const element of rows.elements.filter(row=>row.section_id===section.id))assert.ok(!element.config.introSlide,'Children liturgy uses body directly');
}
assert.ok(publicWorshipCreedStep().elements[0].introSlide,'Keep other services shared defaults');
assert.ok(publicWorshipLordsPrayerStep().elements[0].introSlide);
assert.equal(serviceSectionDisplayTitle('community_confession','나래파송'),'나래파송');
assert.equal(serviceSectionDisplayTitle('community_confession','공동체고백'),'공동체고백');
assert.match(presenterCanonicalLiturgicalBodyText('공동체고백',service),/꿈꾸는 어린이부 공동체/);
const confessionItem={label:'공동체고백',memo:'',raw_title:'',_worshipSectionKey:'community_confession'};
const savedHighlights={textHighlights:[{text:'검단우리교회 공동체',bold:true,color:'#FFC832'},{text:'예배자',bold:true}]};
const savedHighlightsBefore=JSON.stringify(savedHighlights);
const childHighlights=liturgicalBodyTextHighlights(confessionItem,savedHighlights,service);
assert.equal(childHighlights[0].text,'검단우리교회 꿈꾸는 어린이부 공동체');
assert.equal(childHighlights[0].bold,true);assert.equal(childHighlights[0].color,'#FFC832');
assert.equal(JSON.stringify(savedHighlights),savedHighlightsBefore,'Read-time mapping must preserve saved settings');
assert.equal(liturgicalBodyTextHighlights(confessionItem,savedHighlights,{type_id:'sunday-main'})[0].text,'검단우리교회 공동체');
assert.equal(liturgicalBodyTextHighlights({...confessionItem,template_modified:true},{...savedHighlights,slides:['직접 작성한 공동체고백']},service)[0].text,'검단우리교회 공동체');
assert.equal(liturgicalBodyTextHighlights(confessionItem,{textHighlights:[{text:'검단우리교회 공동체',bold:false}]},service)[0].bold,undefined);
assert.equal(liturgicalBodyTextHighlights(confessionItem,{textHighlights:[{text:'검단우리교회 꿈꾸는 어린이부 공동체',bold:false}]},service)[0].bold,undefined);
const items=groupWorshipElements(rows.sections,rows.elements)[service.id];
const offeringVideo={id:'offering-media-fixture',label:'봉헌영상',service_id:service.id,_worshipSectionKey:'offering',_worshipSlotKey:'offering.media',
 memo:serializeServiceItemMemo({elementType:'video',inputMode:'asset',asset:{kind:'video',url:CHILDREN_OFFERING_VIDEO_URL,name:CHILDREN_OFFERING_VIDEO_NAME}})};
const legacyHost='tdulobbnppmpiqqxbvqy.supabase.co';
const edgeHost='mindex-gateway.mindex-b69.workers.dev';
const oldVideo=CHILDREN_OFFERING_VIDEO_URL.replace(edgeHost,legacyHost);
assert.equal(new URL(CHILDREN_OFFERING_VIDEO_URL).hostname,edgeHost);
assert.ok(PRAISE_BACKGROUNDS.every(x=>new URL(x.url).hostname===edgeHost));
assert.ok(isChildrenOfferingVideo(oldVideo));
assert.equal(normalizePresenterMediaSource(oldVideo+'?v=2#t=5'),CHILDREN_OFFERING_VIDEO_URL+'?v=2#t=5');
assert.equal(normalizePresenterMediaSource(oldVideo.split('/services/')[0]+'/../other/private.mp4'),'');
const oldAsset={kind:'imported_deck',url:oldVideo,original:{format:'key',url:oldVideo,size:51,sha256:'a'.repeat(64)},keynoteHtml:{format:'apple-keynote-html-v1',url:oldVideo,sourceSha256:'a'.repeat(64),sha256:'b'.repeat(64),pages:1,poster:oldVideo+'.jpg'},slides:[oldVideo]};
const routed=normalizeServiceAsset(oldAsset);
for(const item of [routed,routed.original,routed.keynoteHtml,routed.slides[0]])assert.equal(item.url,CHILDREN_OFFERING_VIDEO_URL);
assert.equal(routed.keynoteHtml.poster,CHILDREN_OFFERING_VIDEO_URL+'.jpg');
assert.equal(oldAsset.url,oldVideo);
assert.equal(normalizeServiceAudioAsset({url:oldVideo}).url,CHILDREN_OFFERING_VIDEO_URL);
const other=oldVideo.replace(legacyHost,'other.supabase.co');
assert.equal(normalizePresenterMediaSource(other),other);
const storedVideoMemo=offeringVideo.memo;
const videoEditor=renderOfferingVideoInput(offeringVideo,0,serviceItemEditorModel(offeringVideo,{service}),true);
assert.match(videoEditor,/name="query" value="문들아 머리 들어라"/);
assert.doesNotMatch(videoEditor,/offering_video_title/);
const originalSlides=withPresenterElementTrailingBlanks(buildPresenterSlidesForServiceItem(offeringVideo,service,0,{allowHydration:false}),service);
assert.deepEqual(Array.from(originalSlides,s=>s.type),['title-assignee','video','blank']);
assert.equal(originalSlides[0].songTitleContent.title,CHILDREN_OFFERING_VIDEO_TITLE);
assert.equal(originalSlides[1].videoSrc,CHILDREN_OFFERING_VIDEO_URL);
assert.equal(offeringVideo.memo,storedVideoMemo);
applyServiceItemMetadataField(offeringVideo,{dataset:{serviceItemField:'offering_video_title'},value:'직접 입력한 영상 곡명'},service);
const slides=withPresenterElementTrailingBlanks(buildPresenterSlidesForServiceItem(offeringVideo,service,0,{allowHydration:false}),service);
assert.equal(slides[0].songTitleContent.title,'직접 입력한 영상 곡명');
assert.deepEqual(slides[1],{...originalSlides[1],elementTitle:'직접 입력한 영상 곡명'},
  'Title edit updates the element caption and preserves every video and playback field');
const videoRow={id:offeringVideo.id,section_id:offering.id,sort_order:1,element_type:'video',source_ref:{label:'봉헌영상',slotKey:'offering.media'},config:{elementType:'video'}};
const prayerRow={id:'offering-prayer-fixture',section_id:offering.id,sort_order:2,element_type:'title_person',source_ref:{label:'봉헌기도'},config:{elementType:'title_person'}};
applyOfferingVideoBulletinTitles([videoRow],[offeringVideo]);
const vidSource=MindexBulletin.resolveSource({service:{id:service.id,service_date:service.date,service_type_id:'children'},sections:[offering],elements:[videoRow,prayerRow]});
assert.deepEqual(Array.from(vidSource.order,o=>[o.label,o.content]),[['봉헌찬양','직접 입력한 영상 곡명'],['봉헌기도','']]);
const historic={serviceId:service.id,date:service.date,weekly:{order:[{id:prayerRow.id,label:'봉헌기도',content:'',person:'담당'}]}};
assert.equal(MindexBulletin.applySourceSnapshot(vidSource,historic).order[0].content,'직접 입력한 영상 곡명');
assert.equal(historic.weekly.order.length,1,'Never rewrite historical saves');
const unrelatedMemo=parseServiceItemMemo(serializeServiceItemMemo({elementType:'video',asset:{kind:'video',url:'/fixture/another-video.mp4'}}));
assert.ok(!offeringVideoIntro(offeringVideo,unrelatedMemo),'Never infer a title for a different clip');
const youthVideo = {...offeringVideo,raw_title:'청소년부 봉헌 곡명'};
assert.equal(offeringVideoIntro(youthVideo,unrelatedMemo).title,'청소년부 봉헌 곡명');
assert.equal(serviceItemTemplateProjectionKey(youthVideo,{includeLabel:true}),
  serviceItemTemplateProjectionKey({...youthVideo,label:'봉헌찬양',memo:''},{includeLabel:true}),
  'switching the source preserves the standard offering template slot');
const oldPrayer={id:'legacy-prayer',label:'기도',assignee:'담당자',raw_title:'',memo:serializeServiceItemMemo({elementType:'title_person',note:'보존'}),_worshipSectionKey:'decision',_worshipSectionTitle:'기도',_worshipSectionId:'legacy-section',_worshipElementTemplateModified:true};
const beforePrayer=JSON.stringify(oldPrayer);
const normalizedPrayer=projectWorshipServiceItemsFromTemplate(service,[oldPrayer])[0];
assert.equal(normalizedPrayer.label,'결단기도');assert.equal(normalizedPrayer._worshipSectionTitle,'결단');
assert.equal(normalizedPrayer.id,oldPrayer.id);assert.equal(normalizedPrayer.memo,oldPrayer.memo);assert.equal(normalizedPrayer.assignee,oldPrayer.assignee);
assert.equal(normalizedPrayer._worshipSectionId,oldPrayer._worshipSectionId);assert.equal(JSON.stringify(oldPrayer),beforePrayer);
const unrelated=[{...oldPrayer,_worshipSectionKey:'prayer'}];
assert.equal(normalizeLegacyWorshipRoleItems(unrelated),unrelated,'Keep editor references when no legacy roles change');
const call={id:'legacy-call',label:'예배의 부름',assignee:'인도자',raw_title:'',memo:serializeServiceItemMemo({elementType:'title_person'}),_worshipSectionKey:'call'};
const callMemo=parseServiceItemMemo(call.memo);
assert.equal(liturgicalBodyText(call,callMemo,'',service),worshipOpeningBodyText('children'));
assert.equal(resolvePresenterServiceItemContentState(call,callMemo,null,service).state,'filled');
const callSlides=buildPresenterLiturgicalBodySlides(call,{},0,service,callMemo,'');
assert.ok(callSlides.length);assert.equal(callSlides[0].bodyText,worshipOpeningBodyText('children'));assert.ok(!callSlides[0].text.includes('인도자'));
assert.equal(liturgicalBodyText(call,{...callMemo,slides:['직접 입력한 전례문']},'',service),'직접 입력한 전례문');
assert.equal(liturgicalBodyText({...call,_worshipElementTemplateModified:true},{...callMemo,elementType:'body',slides:[]},'',service),'');
assert.equal(liturgicalBodyText(call,callMemo,'',{...service,type_id:'youth'}),'','No invented liturgy for another ministry');
const offeringItem=items.find(i=>i.label==='봉헌찬양');
offeringItem.raw_title='직접 입력한 봉헌곡';
offeringItem.memo=serializeServiceItemMemo({...parseServiceItemMemo(offeringItem.memo),formPreset:{forms:['V1','C','C'],strength:'manual'}});
const before=JSON.stringify(items);
const projected=projectWorshipServiceItemsFromTemplate(service,items);
assert.ok(!rows.elements.some(row=>row.source_ref.label==='인용 구절'));
assert.ok(!projected.some(isPresenterPreparationCitationItem));
assert.ok(youthWorshipTemplate().find(step=>step.sectionKey==='sermon').elements.some(el=>el.label==='인용 구절'));
const manualCitation=presenterPreparationCitationItems(service,projected,['요 3:16']).items;
const reopenedCitations=projectWorshipServiceItemsFromTemplate(service,manualCitation).filter(isPresenterPreparationCitationItem);
assert.equal(reopenedCitations.length,1);
assert.equal(reopenedCitations[0].raw_title,'요한복음 3:16');
const priorCitation=reopenedCitations[0];
const emptyDeleted={...priorCitation,id:'old-empty',raw_title:'',memo:serializeServiceItemMemo({
  elementType:'scripture_body',inputMode:'scripture',templateSuppressed:true
})};
assert.ok(!projectWorshipServiceItemsFromTemplate(service,[...items,emptyDeleted]).some(isPresenterPreparationCitationItem));
const withReplacement=projectWorshipServiceItemsFromTemplate(service,[...items,emptyDeleted,priorCitation]);
assert.deepEqual(withReplacement.filter(isPresenterPreparationCitationItem).map(item=>item.id),[priorCitation.id]);
const storedCitation={...priorCitation,raw_title:'',_worshipElementTemplateModified:false};
const reopenedStored=projectWorshipServiceItemsFromTemplate(service,[...items,storedCitation]);
assert.equal(reopenedStored.find(isPresenterPreparationCitationItem).id,priorCitation.id);
assert.equal(JSON.stringify(items),before,'Projection must not mutate source');
assert.equal(projected.filter(i=>i.id===offeringItem.id).length,1);
assert.equal(projected.find(i=>i.id===offeringItem.id).raw_title,offeringItem.raw_title);
assert.equal(projected.find(i=>i.id===offeringItem.id).memo,offeringItem.memo);
assert.equal(projected.filter(i=>i.label==='봉헌찬양').length,1);
assert.equal(projected.filter(i=>i.label==='봉헌기도').length,1);
const currentTemplate=SERVICE_ORDER_TEMPLATE_FALLBACKS.children;
SERVICE_ORDER_TEMPLATE_FALLBACKS.children=['사도신경','찬양','예배의 부름','성경봉독','설교','결단기도','봉헌','봉헌찬양','봉헌기도','나래파송','주기도문','광고','교제'];
const legacyRows=buildWorshipServiceScaffold(service.id,'children',{service});
const legacy=groupWorshipElements(legacyRows.sections,legacyRows.elements)[service.id];
SERVICE_ORDER_TEMPLATE_FALLBACKS.children=currentTemplate;
for(const label of ['봉헌찬양','봉헌기도','나래파송','설교']) {
 const item=legacy.find(i=>i.label===label);item.raw_title='보존 '+label;item.assignee='직접 담당';
}
const legacyBefore=JSON.stringify(legacy);
const migrated=projectWorshipServiceItemsFromTemplate(service,legacy);
assert.equal(JSON.stringify(legacy),legacyBefore);
for(const label of ['봉헌찬양','봉헌기도','나래파송','설교']) {
 const old=legacy.find(i=>i.label===label);
 const retained=migrated.find(i=>i.id===old.id);
 assert.ok(retained,label+' must retain identity');
 assert.equal(retained.raw_title,old.raw_title);
 assert.equal(retained.assignee,old.assignee);
}
for(const type of ['children','youth','young-adult','sunday-main']) {
 const svc={...service,type_id:type};
 for(const role of ['다같이','다 같이','다함께','인도자','예배 인도자','찬양인도자']) {
  const item={id:'role-fixture',label:'대표기도',raw_title:'대표기도',assignee:role,memo:serializeServiceItemMemo({elementType:'title_person'})};
  const before=JSON.stringify(item);
  assert.equal(cleanPresenterAssignee(role),'');
  const section=presenterSectionForServiceItem(item,0,item.raw_title);
  assert.equal(section.sectionAssignee,'');
  const slide=presenterElementSlideFromMemoCore(item,section,0,parseServiceItemMemo(item.memo),item.raw_title,svc);
  assert.equal(slide.assignee,'');assert.ok(!slide.text.includes(role));
  assert.equal(JSON.stringify(item),before,'Output filtering must preserve bulletin/source');
 }
 assert.equal(cleanPresenterAssignee('김유준 어린이'),'김유준 어린이');
 assert.equal(cleanPresenterAssignee('박소영 전도사님'),'박소영 전도사님');
}
// Navigation uses typed metadata, never the body or a known-text prefix.
for (const label of ['주기도문','사도신경','공동체고백','예배의 부름']) {
 const item={id:'navigation-'+label,label,raw_title:'새로 작성한 본문',memo:serializeServiceItemMemo({elementType:'body',slides:['새로 작성한 본문']})};
 const before=JSON.stringify(item);
 assert.equal(serviceItemLiturgicalNavigationTitle(item),label);
 assert.equal(presenterSectionForServiceItem(item,0,item.raw_title).elementTitle,label);
 assert.equal(serviceSidebarChildItemDisplayParts(item,service).title,'');
 const named={...item,memo:serializeServiceItemMemo({elementType:'body',introSlide:{title:'함께 드리는 고백'},slides:['새로 작성한 본문']})};
 assert.equal(serviceItemLiturgicalNavigationTitle(named),'함께 드리는 고백');
 assert.equal(serviceSidebarChildItemDisplayParts(named,service).title,'함께 드리는 고백');
 assert.equal(JSON.stringify(item),before,'Navigation cannot mutate authored body');
}
assert.equal(serviceItemLiturgicalNavigationTitle({label:'설교',raw_title:'소망',memo:serializeServiceItemMemo({elementType:'title_person'})}),null);
assert.equal(serviceItemLiturgicalNavigationTitle({label:'찬양',_worshipSectionKey:'creed',memo:serializeServiceItemMemo({elementType:'praise'})}),null);
console.log('PASS children order, four praise slots, offering hierarchy, typed content, authored content preservation');
`,c);
