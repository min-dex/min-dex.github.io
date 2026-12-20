const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const c=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync('mindex.inline-text.js','utf8'),c);
vm.runInContext(fs.readFileSync('mindex.bulletin-forest.js','utf8'),c);
vm.runInContext(fs.readFileSync('mindex.bulletin.js','utf8'),c);
const fixture={service:{id:'service',service_date:'2026-09-20',worship_leader:'인도자'},
  sections:[{id:'s',service_id:'service',title:'찬양',section_key:'praise',sort_order:1},
    {id:'p',service_id:'service',title:'대표기도',section_key:'prayer',sort_order:2},
    {id:'w',service_id:'service',title:'설교',section_key:'sermon',sort_order:3}],
  elements:[{id:'a',section_id:'s',sort_order:1,element_type:'praise',song_id:'song',title:'stale song'},
    {id:'b',section_id:'p',sort_order:1,element_type:'title_person',person:'예배 담당자'},
    {id:'c',section_id:'w',sort_order:1,element_type:'title_person',title:'저장된 설교',source_ref:{slotKey:'sermon.title'}},
    {id:'d',section_id:'w',sort_order:2,element_type:'video',title:'송출 영상'}],
  songs:[{id:'song',title:'DB 찬양',hymn_no:309}],calendar:[{date:'2026-09-20',young_adult_prayer:'교회력 담당자'},
    {date:'2026-09-27',young_adult_prayer:'다음 담당자'}]};
const before=JSON.stringify(fixture);
const result=c.window.MindexBulletin.resolveSource(fixture);
for(const type of ['children','youth','young-adult']){
  const bulletin=c.window.MindexBulletin;
  const source=bulletin.resolveSource({service:{service_date:'2026-12-06',service_type_id:type}});
  const doc={...bulletin.normalizeSnapshot({months:{'2026-12':'부서별 원본'}}),source};
  assert.equal(bulletin.fieldValue(doc,'eventsText'),'부서별 원본');
  source.monthlySchedule={month:'2026-12',events:'20일 공통 행사',revision:1};
  assert.equal(bulletin.fieldValue(doc,'eventsText'),'20일 공통 행사');
  assert.equal(bulletin.storedValue(doc).content.months['2026-12'],'부서별 원본');
  source.monthlySchedule.events='';
  assert.equal(bulletin.fieldValue(doc,'eventsText'),'');
  source.monthlySchedule.month='2027-01';
  assert.equal(bulletin.fieldValue(doc,'eventsText'),'부서별 원본');
}
assert.equal(result.order[0].content,'309 DB 찬양');
assert.equal(result.order[1].person,'교회력 담당자');
assert.equal(result.sermon,'저장된 설교');
assert.equal(result.order.length,3);
assert.equal(result.prayers.find(r=>r.date==="2026-09-27").next,true);
assert.equal(JSON.stringify(fixture),before,'Resolver must not mutate saved aggregates');
fixture.calendar[0].young_adult_prayer='';
assert.equal(c.window.MindexBulletin.resolveSource(fixture).order[1].person,'예배 담당자');
fixture.elements.push({id:'creed',section_id:'s',sort_order:9,element_type:'body',title:'사도신경',body:'송출용 신앙고백 전문',source_ref:{label:'사도신경',slotKey:'faith.creed'}},
  {id:'citation',section_id:'w',sort_order:9,element_type:'scripture_body',scripture_reference:'요한복음 1:1',source_ref:{label:'인용 구절',slotKey:'sermon.citation'}});
const fullCopy=c.window.MindexBulletin.resolveSource({...fixture,settings:{compactOrder:false}});
assert.equal(fullCopy.order.find(r=>r.label==='사도신경').content,'송출용 신앙고백 전문');
assert.ok(fullCopy.order.some(r=>r.id==='citation'));
const printOnly=c.window.MindexBulletin.resolveSource({...fixture,settings:{compactOrder:true}});
assert.equal(printOnly.order.find(r=>r.label==='사도신경').content,'');
assert.ok(!printOnly.order.some(r=>r.id==='citation'),'Sermon citations are not separate worship-order readings');
for(const f of c.window.MindexBulletin.defaultFrames()) {
  assert.ok(c.window.MindexBulletin.TOKENS.fontSizes.includes(f.size));
  assert.ok(f.x>=0&&f.y>=0&&f.x+f.w<=297&&f.y+f.h<=210,'Frame stays on paper');
}
console.log('PASS bulletin saved-source resolver, prayer authority, media filtering, numeric frame bounds');

const {monthlyView,profileForDate}=c.window.MindexBulletin;
const view=monthlyView([{date:'2026-09-27',young_adult_prayer:''},{date:'2026-10-04',young_adult_prayer:'담당자'}], '2026-09-20', {}, [{date:'2026-09-27',noGathering:true,label:'연합예배'}]);
assert.equal(view.prayers.length,5);
assert.equal(view.prayers.find(r=>r.next).date,'2026-09-27');
assert.equal(view.prayers.find(r=>r.next).person,'(연합예배)');
assert.equal(view.prayers[0].person,'미정');
assert.equal(monthlyView([], '2026-08-23').prayers.length,6);
const separate=monthlyView([{date:'2026-10-02',church_schedule:'월삭'}], '2026-09-20', {eventsMonth:'2026-10',rosterMonth:'2026-08'});
assert.match(separate.events,/월삭/);assert.equal(separate.prayers[0].date,'2026-08-02');
const currentWeek=monthlyView([{date:'2026-09-20',church_schedule:'지난 주 일정'},{date:'2026-09-27',church_schedule:'이번 주 일정'}], '2026-09-27');
assert.equal(currentWeek.events,'9월 20일  지난 주 일정\n9월 27일  이번 주 일정','Printed monthly panels retain the whole month');
const monthReview=monthlyView([{date:'2026-09-20',church_schedule:'지난 주 일정'},{date:'2026-09-27',church_schedule:'이번 주 일정'}], '2026-09-27',{eventsMonth:'2026-09'});
assert.match(monthReview.events,/지난 주 일정/,'An explicitly selected month may show its complete history');
assert.match(profileForDate('2026-06-28').address,/서구/);
assert.match(profileForDate('2026-07-05').address,/검단구/);
assert.match(profileForDate('2026-05-24').notices,/오전 11시/);
assert.match(profileForDate('2026-05-31').notices,/오후 3시/);
assert.match(profileForDate('2026-09-30').notices,/오후 3시/);
assert.match(profileForDate('2026-10-01').notices,/오전 10시 30분/);
assert.match(profileForDate('2025-01-26').verse,/시편/);
assert.match(profileForDate('2025-02-02').verse,/이사야/);
console.log('PASS dated profiles, complete Sunday roster, exceptions, NEXT and independent months');
const adSource=c.window.MindexBulletin.resolveSource({service:{id:'ad-service',service_date:'2026-09-20'},sections:[{id:'ads',section_key:'announcements',title:'광고',sort_order:1,person:'section person'}],elements:[{id:'ad',section_id:'ads',element_type:'body',title:'광고 본문',person:'예배 담당자',sort_order:1}]});
assert.equal(adSource.order[0].person,'예배 담당자','Bulletin advertisement assignee comes from the worship record');
assert.equal(adSource.news,'광고 본문');
console.log('PASS announcement person and body come from worship records');

for (const person of ['', '   ']) {
  const source=c.window.MindexBulletin.resolveSource({service:{id:'s',service_date:'2026-09-20'},
    sections:[{id:'a',section_key:'announcements',title:'광고',sort_order:1,person:'unused section person'}],
    elements:[{id:'e',section_id:'a',element_type:'body',title:'본문',person,sort_order:1}]});
  assert.equal(source.order[0].person,'','Empty individual assignee must not inherit section metadata');
}
console.log('PASS section assignees are never inherited');

const split=c.window.MindexBulletin.resolveSource({service:{id:'copy',service_date:'2026-09-20'},sections:[{id:'ann',section_key:'announcements'}],elements:[{id:'ann1',section_id:'ann',element_type:'body',body:'오늘도 청년부 예배에 오신 여러분을 환영하고 축복합니다 :)\n1. 오늘 셀 모임입니다.\n2. 청년부 기도 모임(매주 토요일 오후 3시)에 참여 바랍니다.\n3. 검단우리교회는 신천지 출입을 금지합니다.'}]});
assert.equal(split.news,'1. 오늘 셀 모임입니다.');
assert.match(split.notices,/◈ 청년부 기도 모임/);
assert.match(split.notices,/◈ 검단우리교회/);
assert.match(split.welcome,/^오늘도.*환영/);
assert.match(split.announcements,/2\. 청년부 기도 모임/);
console.log('PASS raw announcements and optional print-order compaction');
const doc={fields:{news:'① 그대로'},settings:{theme:'aurora',eventsMonth:'2026-09',compactOrder:true},frames:c.window.MindexBulletin.defaultFrames()};
const stored=c.window.MindexBulletin.storedValue(doc);
assert.equal(stored.layout.background,'26-A1.png');
assert.equal(stored.content.fields.news,'① 그대로');
const restored={};c.window.MindexBulletin.applyStored(restored,{...stored,revision:2});
assert.equal(restored.settings.theme,'26-A1.png');assert.equal(restored.revision,2);
assert.equal(restored.fields.news,'① 그대로');
assert.equal(restored.settings.compactOrder,true);
assert.equal(restored.frames.length,doc.frames.length);
console.log('PASS content/layout serialization and legacy background identity');

const sanitized=c.window.MindexBulletin.normalizeSnapshot({fields:{news:'문구',unexpected:'ignored'},frames:[null,{id:'news',x:999,y:-1,size:Infinity}],settings:{theme:'26-A1.png'},revision:999,id:'wrong'});
assert.equal(sanitized.fields.news,'문구');assert.equal(sanitized.fields.unexpected,undefined);assert.equal(sanitized.revision,undefined);
assert.equal(sanitized.frames.find(f=>f.id==='news').x,10);
assert.doesNotThrow(()=>c.window.MindexBulletin.normalizeSnapshot({frames:{}}));
assert.throws(()=>c.window.MindexBulletin.applyStored({}, {revision:1,content:[],layout:{}}));
assert.throws(()=>c.window.MindexBulletin.applyStored({}, {revision:1,content:{},layout:{frames:{}}}));
fixture.elements.find(e=>e.id==='citation').source_ref.slotKey='sermon.citation.1';
assert.ok(!c.window.MindexBulletin.resolveSource({...fixture,settings:{compactOrder:true}}).order.some(r=>r.id==='citation'));
console.log('PASS safe snapshots, invalid DB layout and canonical citation slot');

const autoValue=c.window.MindexBulletin.storedValue({fields:{},settings:{},frames:[]});
assert.equal(autoValue.layout.background,'auto');
const autoRestored={};c.window.MindexBulletin.applyStored(autoRestored,{...autoValue,revision:1});
assert.equal(autoRestored.settings.theme,'auto');
const noBackground=c.window.MindexBulletin.storedValue({fields:{},settings:{theme:''},frames:[]});
assert.equal(noBackground.layout.background,'');
console.log('PASS automatic background selection and explicit no-background persistence');

const actual=require('./fixtures/bulletin-20260920.json');
const actualBefore=JSON.stringify(actual);
const reference=c.window.MindexBulletin.resolveSource(actual);
assert.equal(reference.scripture,'사무엘상 22:1–5');
assert.match(reference.liturgical,/순교자기념주일/);
assert.equal(reference.order.length,13,'The verified print template includes communal prayer without mutating stored elements');
assert.equal(reference.order.filter(r=>r.label==='성경봉독').length,1);
assert.equal(reference.order.find(r=>r.label==='찬양').content.split('\n').length,4);
assert.equal(reference.order.find(r=>r.label==='사도신경').content,'');
assert.equal(reference.order.find(r=>r.label==='광고').person,'');
assert.equal(reference.news.split('\n').length,2);
assert.equal(reference.notices.split('\n').length,2);
assert.equal(JSON.stringify(actual),actualBefore);
assert.equal(c.window.MindexBulletin.normalizeSnapshot({}).settings.compactOrder,true);
assert.equal(c.window.MindexBulletin.normalizeSnapshot({settings:{compactOrder:false}}).settings.compactOrder,false);
console.log('PASS actual September 20 source: print grouping, array references, calendar note and separate copy');

const B=c.window.MindexBulletin;
const baseDoc=source=>({...B.normalizeSnapshot({}),source});
const commonDoc=baseDoc(B.resolveSource(actual));
assert.equal(B.fieldValue(commonDoc,'church'),'기독교대한성결교회 검단우리교회');
assert.match(B.fieldValue(commonDoc,'eventsText'),/4일 \(금\) 오후 8:00/);
assert.match(B.fieldValue(commonDoc,'notices'),/토요일 오후 3시/);
assert.match(B.fieldValue(commonDoc,'outline'),/길을 잃다/);
const history=[
 {date:'2026-09-06',content:{reuse:{common:{meeting:'새 예배 장소',notices:''},months:{'2026-09':'9월 확인 일정'}},fields:{news:'이전 주 소식',leader:'이전 인도자',outline:'이전 설교'}}},
 {date:'2026-10-04',content:{reuse:{common:{meeting:'미래 장소'},months:{'2026-10':'미래 일정'}}}}
];
const reused=B.resolveSource({...actual,history});
assert.equal(B.fieldValue(baseDoc(reused),'meeting'),'새 예배 장소');
assert.equal(reused.events,'9월 확인 일정');
assert.equal(B.fieldValue(baseDoc(reused),'notices'),'','Explicitly shared blanks override older recurring text in announcements');
assert.ok(!reused.news.includes('이전 주 소식'));
assert.equal(reused.leader,'이재희 청년');
assert.equal(B.reusableContent('2026-09-20','2026-09',history).common.notices,'');
const nextMonth=B.resolveSource({...actual,service:{...actual.service,service_date:'2026-10-01'},history});
assert.equal(nextMonth.events,'','September content must not leak across the month boundary');
assert.equal(nextMonth.common.meeting,'새 예배 장소','Future-dated changes must not apply early');
for(const month of ['01','02','03','04','05','06','07','08','09'])assert.ok(B.reusableContent(`2026-${month}-28`,`2026-${month}`).events,'Every reviewed month has its own original panel');
const edited=baseDoc(reused);edited.fields.meeting='수정한 장소';edited.fields.news='이번 주만';
edited.months={'2026-09':'이번 달 확정 일정','2026-10':'다음 달 확정 일정'};
const saved=B.storedValue(edited);
assert.equal(saved.content.reuse.common.meeting,'수정한 장소');
assert.equal(saved.content.reuse.common.news,undefined);
assert.equal(saved.content.reuse.common.leader,undefined);
assert.equal(saved.content.reuse.months['2026-09'],'이번 달 확정 일정');
const reload=baseDoc(nextMonth);B.applyStored(reload,{...saved,revision:1});
reload.source=B.resolveSource({...actual,history:[{date:'2026-09-13',content:{reuse:{common:{church:'나중에 수정된 교회명'}}}}]});
assert.equal(B.fieldValue(reload,'church'),'기독교대한성결교회 검단우리교회','Saved inherited copy is stable until an explicit source refresh');
assert.equal(B.fieldValue(reload,'eventsText'),'이번 달 확정 일정');
reload.settings.eventsMonth='2026-10';assert.equal(B.fieldValue(reload,'eventsText'),'다음 달 확정 일정');
reload.settings.eventsMonth='2026-09';assert.equal(B.fieldValue(reload,'eventsText'),'이번 달 확정 일정');
reload.fields.church='';assert.equal(B.fieldValue(reload,'church'),'','An intentional blank remains blank');
assert.equal(B.normalizeSnapshot({months:{bad:'discard','2026-09':'keep'},inherited:{common:{news:'discard'},months:{bad:'discard'}}}).months.bad,undefined);
console.log('PASS monthly reuse, dated common copy, week/month isolation, explicit blanks and saved inherited values');

const legacy=B.reusableContent('2026-09-20','2026-09',[{date:'2026-09-06',content:{fields:{church:'기존에 수정한 교회명',eventsText:'기존 월간 일정',news:'복사하면 안 되는 소식'}}}]);
assert.equal(legacy.common.church,'기존에 수정한 교회명');assert.equal(legacy.events,'기존 월간 일정');assert.equal(legacy.common.news,undefined);


const frozenSource=B.resolveSource(actual);
const frozenDoc=baseDoc(frozenSource);
frozenDoc.fields.announcer='';
frozenDoc.settings.outlineColumns=2;
const publication=B.storedValue(frozenDoc);
assert.equal(publication.layout.outlineColumns,2);
assert.equal(publication.content.outlineColumns,undefined,'Column layout belongs to layout data');
const publicationDoc={};B.applyStored(publicationDoc,{...publication,revision:1});
const changedSource={...frozenSource,sermon:'changed sermon',news:'changed news',leader:'changed leader',order:[],prayers:[]};
const frozenAgain=B.applySourceSnapshot(changedSource,publicationDoc.sourceSnapshot);
assert.equal(frozenAgain.sermon,frozenSource.sermon);
assert.equal(frozenAgain.news,frozenSource.news);
assert.equal(JSON.stringify(frozenAgain.prayers),JSON.stringify(frozenSource.prayers));
assert.equal(B.applySourceSnapshot(changedSource,null).sermon,'changed sermon');
assert.equal(B.applySourceSnapshot({...changedSource,id:'different'},publicationDoc.sourceSnapshot).sermon,'changed sermon');
const anotherMonth=B.applySourceSnapshot({...changedSource,rosterMonth:'2026-10'},publicationDoc.sourceSnapshot);
assert.equal(anotherMonth.prayers.length,0,'An unrecorded month must use newly loaded calendar data');
const live=B.resolveSource({...actual,settings:{archiveReference:false}});
assert.equal(live.leader,'');
assert.equal(live.outline,undefined);
const future=B.resolveSource({...actual,service:{...actual.service,service_date:'2026-10-04'}});
assert.equal(future.hasArchiveReference,false);
assert.equal(future.leader,'');
assert.equal(future.outline,undefined);
assert.equal(future.order.filter(r=>r.label==='기도').length,1,'The printed prayer belongs to the youth template, not individual issue exceptions');
console.log('PASS published source freezing, explicit refresh, month isolation, layout storage and no historical weekly-copy leakage');


const childSource=B.resolveSource({...actual,service:{...actual.service,service_type_id:'children',service_date:'2026-10-04'}});
const childDoc={...baseDoc(childSource),settings:{design:'children'},frames:B.defaultFrames('children')};
const childPublication=B.storedValue(childDoc);
const childKeys=['monthlyTheme','memoryVerse','memoryReference','readingPlan','issue'];
const changedChild={...childSource,...Object.fromEntries(childKeys.map(k=>[k,'changed '+k]))};
const restoredChild=B.applySourceSnapshot(changedChild,childPublication.content.sourceSnapshot);
for(const key of childKeys)assert.equal(restoredChild[key],childSource[key],key+' must stay at publication time');
const refreshedChild=B.applySourceSnapshot(changedChild,null);
assert.equal(refreshedChild.monthlyTheme,'changed monthlyTheme');
const oldChild=JSON.parse(JSON.stringify(childPublication.content.sourceSnapshot));
for(const key of childKeys)delete oldChild.weekly[key];
assert.equal(B.applySourceSnapshot(changedChild,oldChild).monthlyTheme,'changed monthlyTheme','Older snapshots retain live fallback for previously unsaved fields');
for(const content_state of [{state:'suppressed'},{status:'suppressed'}]){
 const hiddenId=actual.elements[0].id;
 const hidden=B.resolveSource({...actual,elements:actual.elements.map(el=>el.id===hiddenId?{...el,content_state}:el)});
 assert.ok(!hidden.order.some(row=>row.id===hiddenId),'Both persisted suppression shapes must stay out of print');
}
console.log('PASS children publication snapshot, explicit refresh, old snapshot fallback and suppressed print items');

// Announcement content remains authoritative even for dates with an issued PDF.
for (const department of ['young-adult','children']) {
  const input={service:{id:'monthly-news',service_date:'2026-09-20',service_type_id:department},
    sections:[{id:'ads',section_key:'announcements',title:'광고',sort_order:1}],
    elements:[{id:'news',section_id:'ads',element_type:'body',body:'① 부서 모임 안내\n② 온세대 월삭예배 안내',sort_order:1}]};
  for (const archiveReference of [undefined,true,false]) {
    const news=B.resolveSource({...input,settings:{archiveReference}});
    assert.equal(news.news,input.elements[0].body,'Issued PDF copy must not replace the service announcements');
    assert.equal(B.fieldValue({...baseDoc(news),fields:{news:''}},'news'),'','An explicit bulletin edit stays authoritative');
  }
  input.elements[0].body='';input.elements[0].title='';
  assert.equal(B.resolveSource(input).news,'','Cleared announcements must not restore old PDF news');
}
console.log('PASS department announcements preserve all-generation monthly service notices over archive copy');

const marked=B.resolveSource({service:{id:'bold',service_date:'2026-10-04',service_type_id:'young_adult'},sections:[{id:'a',section_key:'announcements'}],elements:[{id:'b',section_id:'a',element_type:'body',body:'오늘도 **청년부 예배**에 오신 여러분을 환영하고 축복합니다 :)\n1. **온세대 월삭예배** 안내\n2. 청년부 **기도 모임**(매주 토요일 오후 3시)에 참여 바랍니다.'}]});
assert.match(marked.news,/온세대 월삭예배/);assert.doesNotMatch(marked.news,/환영|기도 모임/);assert.match(marked.notices,/\*\*기도 모임\*\*/);
console.log('PASS explicit bold retains welcome and recurring-notice classification');
const wholeBold=B.resolveSource({service:{id:'whole-bold',service_date:'2026-10-04',service_type_id:'young_adult'},sections:[{id:'a',section_key:'announcements'}],elements:[{id:'b',section_id:'a',element_type:'body',body:'**1. 온세대 월삭예배 안내**\n**2. 청년부 기도 모임(매주 토요일 오후 3시)에 참여 바랍니다.**'}]});
assert.doesNotMatch(wholeBold.news,/기도 모임/,'Whole-line bold must not move recurring notices into weekly news');
assert.match(wholeBold.notices,/기도 모임/);
assert.equal(wholeBold.notices.replace(/\*\*/g,''),'◈ 청년부 기도 모임(매주 토요일 오후 3시)에 참여 바랍니다.');
console.log('PASS whole-line bold announcements retain recurring-notice classification');

const youthWelcome='오늘도 **청소년부 예배**에 오신 여러분을 **환영**하고 **축복**합니다 :)';
const youthGreeting=B.resolveSource({service:{id:'youth-greeting',service_date:'2026-10-11',service_type_id:'youth'},sections:[{id:'a',section_key:'announcements'}],elements:[{id:'b',section_id:'a',element_type:'body',body:youthWelcome+'\n1. 이번 주 모임 안내'}]});
assert.equal(youthGreeting.welcome,youthWelcome);
assert.equal(youthGreeting.news,'1. 이번 주 모임 안내');
console.log('PASS youth welcome retains explicit bold and stays separate from news');

const repeatedPrayer='◇ 청년부 **기도 모임**(매주 토요일 오전 10시 30분 / 1층 청년부실)에 많은 참여 바랍니다.';
const repeatedBan='◇ 검단우리교회는 신천지 추수꾼 및 각종 이단의 출입을 금지합니다.';
for(const marker of ['◇','◆','◈']){
 const combined='① 이번 주 모임 안내\n'+repeatedPrayer.replace('◇',marker)+'\n'+repeatedBan.replace('◇',marker);
 const legacy={fields:{news:combined,notices:'◈ 청년부 기도 모임(매주 토요일 오후 3시)에 참여 바랍니다.\n◈ 검단우리교회는 신천지 출입을 금지합니다.'},settings:{},source:{},profile:{}};
 const before=JSON.stringify(legacy);
 assert.equal(B.fieldValue(legacy,'news'),'① 이번 주 모임 안내');
 assert.equal(B.fieldValue(legacy,'notices'),legacy.fields.notices,'Existing footer wording and date-specific time win');
 assert.equal(JSON.stringify(legacy),before,'Display normalization never mutates saved data');
 legacy.fields.notices='';
 assert.equal((B.fieldValue(legacy,'notices').match(/기도 모임/g)||[]).length,1);
 assert.match(B.fieldValue(legacy,'notices'),/\*\*기도 모임\*\*/);
 assert.match(B.fieldValue(legacy,'notices'),/출입을 금지/);
 const sourceOnly={fields:{},settings:{},source:{news:combined},profile:{notices:''}};
 assert.equal(B.fieldValue(sourceOnly,'news'),'① 이번 주 모임 안내');
 assert.match(B.fieldValue(sourceOnly,'notices'),/오전 10시 30분/);
}
console.log('PASS diamond recurring notices move to footer for old fields and snapshots, without duplicates or stored mutations');

const cellCalendar=[{date:'2026-11-08',church_schedule:'청년부 자율 셀 모임 / 기도회'},{date:'2026-11-15',church_schedule:'연합예배 / 청년부 연합 셀 모임'}];
const cellRoster=monthlyView(cellCalendar,'2026-11-22');
assert.equal(cellRoster.prayers.find(r=>r.date==='2026-11-08').person,'(자율 셀 모임)');
assert.equal(cellRoster.prayers.find(r=>r.date==='2026-11-15').person,'(연합 셀 모임)');
assert.equal(monthlyView(cellCalendar,'2026-11-22',{},[],'children').prayers.find(r=>r.date==='2026-11-08').person,'미정');
console.log('PASS calendar-linked cell gathering labels and department isolation');
{
 const resolve=c.window.MindexBulletin.memoryPassage;
 const resolved=[{normalized:'A',verses:[{text:'첫  문장'}]},{normalized:'B',verses:[{text:'둘째'}]}];
 const result=resolve({references:['B','A'],resolved});
 assert.equal(result.reference,'B, A');
 assert.equal(result.text,'둘째 첫 문장');
 assert.throws(()=>resolve({references:['A','C'],resolved}),/찾지 못했습니다/);
}
