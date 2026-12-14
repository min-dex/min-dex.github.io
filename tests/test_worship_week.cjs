const assert=require('node:assert/strict');
require('../mindex.worship-week.js');
const {build}=globalThis.MindexWorshipWeek;
const entry=(day,type,aliases=[])=>({source:{service_date:day,service_type_id:type,aliases},candidates:[{raw_title:'곡'}]});
const input=[entry('2026-08-23','sun_3rd',['온세대 찬양예배'])];
const before=JSON.stringify(input);
const result=build(input,[{service_date:'2026-08-28',service_type_id:'fri',service_alias:'문화예배',no_gathering:true}]);
assert.equal(result[0].entries.length,2);
assert.equal(result[0].entries[1].weeklyStatus,'집회 없음');
assert.equal(result[0].entries[1].source.service_date,'2026-08-28');
assert.equal(JSON.stringify(input),before);
const repeat=build([entry('2026-01-04','youth'),entry('2026-01-18','youth')]);
assert.equal(repeat.length,2);
assert.ok(repeat.every(group=>group.entries.length===1));
const future=build([entry('2099-01-04','youth')],[{id:'future-empty',service_date:'2099-01-18',service_type_id:'young_adult'}]);
assert.equal(future.length,2);
assert.equal(future[0].entries.length,1);
assert.equal(future[0].entries[0].source.id,'future-empty');
assert.equal(future[0].entries[0].weeklyStatus,'콘티 미등록');
assert.equal(future[1].entries[0].candidates.length,1);
const friday=build([entry('2026-09-04','monthly')]);
assert.equal(friday[0].entries.length,1);assert.equal(friday[0].entries[0].source.service_type_id,'monthly');
assert.equal(build([],[]).length,0);
assert.equal(build([],[{service_date:'2026-09-06',service_type_id:'sun_1st'}]).length,0);
const preserved=build([...input,entry('2026-08-23','children')]);assert.equal(preserved[0].entries[1].candidates.length,1);
const nursery=build([entry('2026-08-23','kindergarten')]);assert.equal(nursery[0].entries[0].slotName,'유치부 예배');
const explicit=build([{source:{service_date:'2026-04-05',service_type_id:'youth',weekly_status:'집회 없음',weekly_reason:'부활절 연합예배'},candidates:[]}]);
assert.equal(explicit[0].entries[0].weeklyReason,'부활절 연합예배');
console.log('PASS actual worship records only, no fabricated weeks or departments, future saved worship preserved, explicit absence, immutability');

const {info,layout}=globalThis.MindexWorshipWeek;
assert.equal(info('2026-11-01').title,'11월 1주');
assert.equal(info('2026-12-05').title,'12월 1주');
assert.equal(info('2026-11-29').key,'2026-11-29');
assert.equal(info('2026-02-31').key,'');
const fixed=layout([entry('2026-11-05','special'),entry('2026-11-01','sun_2nd'),entry('2026-11-02','special')]);
assert.deepEqual(fixed.public.map(s=>s.id),['sunday-second','sunday-main','sunday-afternoon','wednesday','friday']);
assert.deepEqual(fixed.departments.map(s=>s.id),['nursery','children','youth','young-adult']);
assert.equal(fixed.public[0].entries.length,1);
assert.equal(fixed.public[1].entries.length,0);
assert.deepEqual(fixed.special.map(s=>s.source.service_date),['2026-11-02','2026-11-05']);
console.log('PASS Wednesday month/week, fixed empty slots and date-ordered special services');

// A growing archive must not reread every date once per week.
let dateReads=0;
const history=Array.from({length:208},(_,i)=>{
  const day=new Date(Date.UTC(2023,0,1+i*7)).toISOString().slice(0,10);
  return {source:{get service_date(){dateReads++;return day},service_type_id:'wed'},candidates:[{}]};
});
const weeks=build(history);
assert.equal(weeks.length,208);
assert.equal(dateReads,history.length);
assert.equal(weeks[0].key,'2026-12-20');
assert.equal(weeks.at(-1).key,'2023-01-01');
const crossing=build([entry('2025-12-28','sun_3rd',['온세대']),entry('invalid','wed')],
  [{id:'jan',service_date:'2026-01-02',service_type_id:'children'}]);
assert.equal(crossing.length,1);
assert.equal(crossing[0].entries[1].weeklyStatus,'집회 없음');
console.log('PASS single date scan, invalid date exclusion and cross-year shared week');
