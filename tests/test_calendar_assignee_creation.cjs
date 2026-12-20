const { readRuntimeSource } = require('./helpers/runtime-source.cjs');
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={console,document:{addEventListener(){}},localStorage:{getItem(){return null}},setTimeout,clearTimeout,URL,URLSearchParams,crypto:require('node:crypto').webcrypto};c.window=c;c.__mindexRuntimeStarted=true;c.location={search:'',hash:'',pathname:'/'};vm.createContext(c);
for(const f of ['mindex.constants.js','mindex.inline-text.js','mindex.worship-model.js','mindex.worship-persistence.js','mindex.presenter.js','mindex.worship-input.js','mindex.worship-source.js','mindex.setlist-links.js','mindex.bulletin.js','mindex.praise-storage.js','app.js'])vm.runInContext(readRuntimeSource(f),c,{filename:f});
c.assert=assert;
// The fixture DB enforces the production element_type check from the schema.
const schema=fs.readFileSync(require('node:path').join(__dirname,'../scripts/worship-schema.sql'),'utf8');
const typeCheck=schema.split('create table if not exists public.mindex_worship_elements')[1].match(/element_type in \(([^)]*)\)/)[1];
c.DB_ELEMENT_TYPES=new Set(Array.from(typeCheck.matchAll(/'([a-z_]+)'/g),m=>m[1]));
assert.ok(c.DB_ELEMENT_TYPES.has('plain_text')&&!c.DB_ELEMENT_TYPES.has('title'));
(async()=>{try{await vm.runInContext(`(async()=>{
 state.calendarLoaded=true;state.calendarData=[{date:'2026-09-13',nursery_prayer:'유치부 담당',children_prayer:'어린이 담당',youth_prayer:'청소년 담당',young_adult_prayer:'청년 담당',youth_offering_prayer:'봉헌 담당'}];
 const stored={mindex_worship_services:[],mindex_worship_sections:[],mindex_worship_elements:[]};let fail=false;let writes=0;
 state.client={};
 worshipAtomicClient=async()=>({
   creationId:()=>crypto.randomUUID(),pending:()=>null,finishCreation(){},
   async create({service,rows}) {
     writes++;
     for(const element of rows.elements)assert.notEqual(element.input_mode,null,'Required DB column rejects explicit null');
     for(const element of rows.elements)if(!DB_ELEMENT_TYPES.has(element.element_type))throw new Error('violates check constraint mindex_worship_elements_element_type_check: '+element.element_type);
     if(fail)throw new Error('fixture write failure');
     const aggregate=JSON.parse(JSON.stringify({service,sections:rows.sections,elements:rows.elements}));
     stored.mindex_worship_services.push(aggregate.service);
     stored.mindex_worship_sections.push(...aggregate.sections);
     stored.mindex_worship_elements.push(...aggregate.elements);
     return aggregate;
   }
 });
 const childRows=await calendarAssigneeRowsForNewService({id:'child-original',type_id:'children',date:'2026-09-13'});
 function checkChildOrder(rows) {
   assert.equal(rows.elements.length,16,'The default children order includes Scripture reading but no optional sermon citation');
   assert.ok(!rows.elements.some(e=>e.source_ref.label==='인용 구절'));
   const sermon=rows.sections.find(s=>s.title==='설교');
   assert.deepEqual(Array.from(rows.elements.filter(e=>e.section_id===sermon.id),e=>e.source_ref.slotKey),['sermon.title']);
   const reading=rows.sections.find(s=>s.title==='성경봉독');
   assert.ok(rows.elements.some(e=>e.section_id===reading.id),'Keep the separate Scripture reading');
 }
 checkChildOrder(childRows);
 assert.deepEqual(Array.from(childRows.sections,s=>s.title),['준비','사도신경','찬양','예배의 부름','성경봉독','설교','결단','봉헌','나래파송','주기도문','광고','교제']);
 assert.equal(childRows.elements.find(e=>e.source_ref.label==='봉헌기도').person,'어린이 담당');
 assert.equal(childRows.elements.filter(e=>e.element_type==='praise'&&/^찬양/.test(e.source_ref.label)).length,4);
 assert.match(childRows.elements.find(e=>e.source_ref.label==='예배의 부름').config.slides.join(' '),/꿈꾸는 어린이부 여러분/);
 const decemberChild={id:'child-december',type_id:'children',date:'2026-12-06'};
 const decemberRows=await calendarAssigneeRowsForNewService(decemberChild);
 checkChildOrder(decemberRows);
 const decemberSermon=decemberRows.elements.find(e=>e.source_ref.slotKey==='sermon.title');
 assert.equal(decemberSermon.person,'박소영 전도사님','New children service uses the sermon default');
 assert.equal(childRows.elements.find(e=>e.source_ref.slotKey==='sermon.title').person,decemberSermon.person,'Creation does not depend on the date');
 const storedBlankSermon={id:'blank-sermon',label:'설교',assignee:''};
 for(const service of [decemberChild,{...decemberChild,date:'2026-09-13'}]){
   assert.equal(serviceItemEditableAssigneeValue(storedBlankSermon,service),'','Reading an existing service must leave a blank sermon assignee blank');
   assert.equal(buildWorshipServiceScaffold(service.id,service.type_id,{service}).elements.find(e=>e.source_ref.slotKey==='sermon.title').person,'','Projection must not backfill the creation default');
 }
 const explicitSermon={id:'explicit-sermon',label:'설교',assignee:'회차별 설교 담당'};
 assert.equal(serviceItemEditableAssigneeValue(explicitSermon,decemberChild),'회차별 설교 담당');
 assert.equal(mergeTemplateProjectionItem({label:'설교',assignee:decemberSermon.person},explicitSermon).assignee,'회차별 설교 담당');
 assert.equal(defaultServiceSermonLeader('youth','2026-12-06'),'','Youth defaults stay independent');
 const originalChildPrayer=state.calendarData[0].children_prayer;state.calendarData[0].children_prayer='';
 const childBlank=await calendarAssigneeRowsForNewService({id:'child-blank',type_id:'children',date:'2026-09-13'});
 checkChildOrder(childBlank);assert.ok(childBlank.elements.filter(e=>e.source_ref.slotKey!=='sermon.title').every(e=>!e.person),'Blank child roster must not borrow nursery names');
 state.calendarData[0].children_prayer=originalChildPrayer;
 SERVICE_ORDER_TEMPLATE_FALLBACKS.nursery=[...SERVICE_ORDER_TEMPLATE_FALLBACKS.nursery,publicWorshipPrayerStep()];
 SERVICE_ORDER_TEMPLATE_FALLBACKS.children=[...SERVICE_ORDER_TEMPLATE_FALLBACKS.children,publicWorshipPrayerStep()];
 const payloads=['nursery','children','youth','young-adult'].map(type=>autoWorshipServicePayload({typeId:type,date:'2026-09-13'}));
 const created=await insertWorshipServicesWithCalendarAssignees(payloads);assert.equal(created.length,4);assert.equal(writes,4,'Each service must use one atomic aggregate creation');assert.equal(stored.mindex_worship_elements.length,21,'Children order without automatic sermon citation plus other departments’ assigned rows');
 state.services=created.map(normalizeWorshipService);
 state.calendarData[0].young_adult_prayer='바뀐 교회력';
 for(const service of state.services){const rows=groupWorshipElements(stored.mindex_worship_sections,stored.mindex_worship_elements)[service.id];const prayer=rows.find(x=>x.label==='대표기도');const expected=service.type_id==='nursery'?'유치부 담당':service.type_id==='children'?'어린이 담당':service.type_id==='youth'?'청소년 담당':'청년 담당';assert.equal(prayer.assignee,expected);assert.equal(serviceItemEditableAssigneeValue(prayer,service),expected);assert.equal(serviceItemEditableAssigneeValue({...prayer,assignee:''},service),'','Explicit clear must not refill');}
 const child=state.services.find(s=>s.type_id==='children');
 assert.equal(groupWorshipElements(stored.mindex_worship_sections,stored.mindex_worship_elements)[child.id].find(x=>x.label==='설교').assignee,'박소영 전도사님');
 const offering=groupWorshipElements(stored.mindex_worship_sections,stored.mindex_worship_elements)[child.id].find(x=>x.label==='봉헌기도');
 state.calendarData[0].children_prayer='바뀐 명단';
 assert.equal(serviceItemEditableAssigneeValue(offering,child),'어린이 담당');
 assert.equal(serviceItemEditableAssigneeValue({...offering,assignee:'직접 수정'},child),'직접 수정');
 assert.equal(serviceItemEditableAssigneeValue({...offering,assignee:''},child),'');
 const before=stored.mindex_worship_services.length;fail=true;await assert.rejects(insertWorshipServicesWithCalendarAssignees([autoWorshipServicePayload({typeId:'young-adult',date:'2026-09-13'})]),/fixture write failure/);assert.equal(stored.mindex_worship_services.length,before,'Partial creation rollback');assert.equal(state.services.length,4);
 const oldEnsure=ensureWorshipServiceRowsLoadedForPersistence;
 ensureWorshipServiceRowsLoadedForPersistence=async()=>{};
 const savedServices=state.services;
 state.services=[{id:'legacy-child',type_id:'children',date:'2026-09-06'}];
 state.worshipSections=[{id:'legacy-ad',service_id:'legacy-child',section_key:'announcements'}];
 state.worshipElements=[
  {id:'old-text',section_id:'legacy-ad',sort_order:1,element_type:'title_content',body:'보존할 광고',input_mode:null,config:{},source_ref:{label:'광고'}},
  {id:'old-video',section_id:'legacy-ad',sort_order:2,element_type:'video',input_mode:null,asset:{url:'https://example.com/ad.mp4',kind:'video'},config:{},source_ref:{label:'참고 화면'}},
  {id:'old-config',section_id:'legacy-ad',sort_order:3,element_type:'plain_text',input_mode:null,config:{inputMode:'text'},source_ref:{label:'안내'}},
  {id:'explicit',section_id:'legacy-ad',sort_order:4,element_type:'plain_text',input_mode:'config',config:{},source_ref:{label:'설정'}},
 ];
 const oldRows=JSON.stringify(state.worshipElements);
 const scaffold={sections:[{id:'new-ad',service_id:'new-child',section_key:'announcements'}],elements:[]};
 assert.equal((await copyPreviousDepartmentAnnouncements({id:'new-child',type_id:'children',date:'2026-09-13'},scaffold)).size,4);
 assert.deepEqual(Array.from(scaffold.elements,e=>e.input_mode),['text','asset','text','config']);
 assert.equal(scaffold.elements[0].body,'보존할 광고');assert.equal(scaffold.elements[1].asset.url,'https://example.com/ad.mp4');
 assert.equal(JSON.stringify(state.worshipElements),oldRows,'Previous announcements are immutable');
 fail=false;
 const oldSnapshot=buildServiceDocumentSnapshot;buildServiceDocumentSnapshot=()=>({sourceText:'fixture'});
 const [withCopiedAds]=await insertWorshipServicesWithCalendarAssignees([autoWorshipServicePayload({typeId:'children',date:'2026-09-13'})]);
 buildServiceDocumentSnapshot=oldSnapshot;
 assert.equal(stored.mindex_worship_elements.filter(e=>stored.mindex_worship_sections.some(s=>s.id===e.section_id&&s.service_id===withCopiedAds.id)&&e.body==='보존할 광고').length,1,'Atomic creation includes the preserved legacy announcement');
 ensureWorshipServiceRowsLoadedForPersistence=oldEnsure;state.services=savedServices;
 const oldLoad=loadCalendarData;loadCalendarData=async()=>{};state.calendarLoaded=false;const beforeWrites=writes;await assert.rejects(insertWorshipServicesWithCalendarAssignees([autoWorshipServicePayload({typeId:'youth',date:'2026-09-13'})]),/교회력/);assert.equal(writes,beforeWrites,'Calendar failure must precede writes');loadCalendarData=oldLoad;
 fail=false;state.calendarLoaded=true;
 // 2026-12-13: children placeholders (결단기도, 반별 모임) are template "title"
 // steps. Creation must store the DB type the save path writes, so a normal
 // Sunday creates every department and the afternoon service.
 const sundayRows=await calendarAssigneeRowsForNewService({id:'child-1213',type_id:'children',date:'2026-12-13'});
 assert.ok(sundayRows.elements.some(e=>e.element_type==='title'),'Fixture covers template title placeholders');
 assert.ok(worshipCreationRowsForDb(sundayRows).elements.every(e=>DB_ELEMENT_TYPES.has(e.element_type)));
 const sunday=['children','youth','young-adult','sunday-afternoon'].map(type=>autoWorshipServicePayload({typeId:type,date:'2026-12-13'}));
 const sundayCreated=await insertWorshipServicesWithCalendarAssignees(sunday);
 assert.deepEqual(Array.from(sundayCreated,s=>s.service_type_id||s.type_id).map(worshipAppServiceTypeId),['children','youth','young-adult','sunday-afternoon']);
 // A retry reuses frozen rows from an earlier failed attempt; they are mapped too.
 const frozen={id:'frozen-row',sectionId:'frozen-section',patch:{sort_order:1,element_type:'title',input_mode:'text',config:{},source_ref:{label:'반별 모임'}}};
 const realAtomic=worshipAtomicClient;let retryRows=null;
 worshipAtomicClient=async()=>{const base=await realAtomic();return {...base,pending:()=>({operation:'create',request:{sections:[{id:'frozen-section',patch:{sort_order:1,section_key:'fellowship'}}],elements:[frozen],document:{sourceText:'fixture'}}}),async create(input){retryRows=input.rows;return base.create(input);}};};
 await insertWorshipServicesWithCalendarAssignees([autoWorshipServicePayload({typeId:'children',date:'2026-12-20'})]);
 assert.equal(retryRows.elements[0].element_type,'plain_text');
 // One failing service must not stop the independent services after it.
 let rejectType='children';
 worshipAtomicClient=async()=>{const base=await realAtomic();return {...base,async create(input){if(worshipAppServiceTypeId(input.service.service_type_id)===rejectType)throw new Error('fixture children failure');return base.create(input);}};};
 const beforeIsolated=stored.mindex_worship_services.length;
 await assert.rejects(insertWorshipServicesWithCalendarAssignees(['sunday-main','children','youth','sunday-afternoon'].map(type=>autoWorshipServicePayload({typeId:type,date:'2026-12-27'}))),/fixture children failure/);
 assert.deepEqual(stored.mindex_worship_services.slice(beforeIsolated).map(s=>worshipAppServiceTypeId(s.service_type_id)),['sunday-main','youth','sunday-afternoon']);
 worshipAtomicClient=realAtomic;
 const wed=await insertWorshipServicesWithCalendarAssignees([{id:'wed-leader',service_type_id:'wed',service_date:'2026-08-12',worship_leader:'unused',praise_leader:''}]);
 assert.equal(wed[0].worship_leader,'');assert.equal(wed[0].praise_leader,'');
 assert.equal(serviceWorshipLeaderLabel({worshipLeader:'unused'}),'');
 assert.equal(servicePraiseLeaderLabel({type_id:'sunday-first',praiseLeader:'김석범 목사'}),'김석범 목사');
 console.log('PASS all departments: persisted prayer/offering, no live overwrite, explicit clear, one atomic create per service, failed creation preserves confirmed services');
})()`,c);}catch(e){console.error(e);process.exitCode=1}})();
