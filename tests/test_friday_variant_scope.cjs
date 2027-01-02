const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const context = {state: {}, serviceTypeById: () => null, parseLocalDate: value => new Date(`${value}T12:00:00`)};
vm.createContext(context);
vm.runInContext(source.slice(source.indexOf('const FRIDAY_SERVICE_VARIANT_START_DATE'),
  source.indexOf('const ALL_GENERATION_MAIN_PRAISE_SERVICE_ALIAS')), context);
for (const name of ['toLocalDateStr', 'annualServiceRule', 'fridayScheduleChoice', 'fridayVariantTarget', 'fridayWeekOfMonth', 'fridayServiceVariantForDate', 'autoFridayServiceTarget']) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0);
  vm.runInContext(source.slice(start, source.indexOf('\n}\n', start) + 2), context);
}
for (const [date, key] of [['2026-08-07','monthly'],['2026-08-14','culture'],
  ['2026-08-21','3355'],['2026-08-28','district-union'],
  ['2026-09-04','monthly'],['2026-09-25','district-union'],['2026-10-23','district-union']]) {
  assert.equal(context.fridayServiceVariantForDate(date)?.key, key, date);
}
for (const date of ['2026-07-17','2026-09-11','2026-09-18','2026-10-09',
  '2026-10-16','2026-10-30','2026-11-27','2027-01-22','2027-08-27','2027-08-13','2027-08-20']) {
  assert.equal(context.fridayServiceVariantForDate(date), null, date);
  const target = context.autoFridayServiceTarget(date);
  assert.equal(target.typeId, 'friday');
  assert.equal(target.sourceRef, undefined);
  assert.equal(target.alias, undefined);
}
assert.equal(context.fridayServiceVariantForDate('2026-09-13'), null);
assert.equal(context.fridayServiceVariantForDate('2026-07-03'), null);
for (const date of ['2026-08-07', '2026-09-04', '2026-10-02']) {
  const target = context.autoFridayServiceTarget(date);
  assert.equal(target.typeId, 'monthly');
  assert.equal(target.alias, '온세대 월삭예배', date);
}
assert.equal(context.autoFridayServiceTarget('2027-01-01'), null);
assert.equal(context.autoFridayServiceTarget('2027-01-08').typeId,'friday');
assert.equal(context.autoFridayServiceTarget('2027-02-05').typeId,'friday');
assert.equal(context.fridayServiceVariantForDate('2026-12-25'), null);
assert.deepEqual(structuredClone(context.autoFridayServiceTarget('2026-12-25')),
  {typeId:'special',date:'2026-12-25',alias:'성탄예배',sourceRef:{start_time:'10:30'}});
context.serviceTypeById = () => ({_worshipConfig:{fridayScheduleV1:{
  from:'2027-01-01',weeks:['monthly','regular','regular','regular','regular'],dates:{'2027-01-08':'skip'}
}}});
assert.equal(context.autoFridayServiceTarget('2027-01-08'), null);
assert.equal(context.autoFridayServiceTarget('2027-02-05').typeId,'monthly');
console.log('PASS historical Friday variants, regular fourth Fridays and Christmas');
