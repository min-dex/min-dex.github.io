import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {api,backfillWorshipList} from './api.mjs';
import {worship} from './bridge.mjs';
import {checkDocument} from './document-check.mjs';
import {prepareWorshipRowsCreate} from '../../mindex.worship-atomic-client.mjs';
import {installBulletinClock} from './bulletin-clock.mjs';
import {beginRollbackWindow} from './rollback.mjs';
import {createSchedule} from './worship-schedule.mjs';
import {runSchedule} from './scheduled-gateway.mjs';
const require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require('miniflare');
const {build}=require('esbuild');
const {withPrimaryPlacement}=require('./gateway-placement.cjs');
const base=Object.freeze({workers_dev:false,vars:Object.freeze({WORSHIP_AUTOMATION:'off'})});
assert.equal(withPrimaryPlacement(base),base);
assert.deepEqual(withPrimaryPlacement(base,'HKG'),{...base,placement:{region:'aws:ap-east-1'}});
assert.equal(withPrimaryPlacement(base,'ICN').placement.region,'aws:ap-northeast-2');
assert.throws(()=>withPrimaryPlacement(base,'unknown'));
assert.throws(()=>withPrimaryPlacement({placement:{mode:'smart'}},'HKG'));
const now=Date.parse('2027-01-02T14:59:00Z');
const types=['sun_1st','sun_2nd','sun_3rd','sunday-afternoon','fri','wed','monthly','children','nursery','youth','young_adult'].map(id=>({id,display_name:id,config:{autoScheduleEnabled:true}}));
const calendar=[{id:randomUUID(),date:'2027-01-03',young_adult_prayer:'테스트 청년',youth_prayer:'학생',youth_offering_prayer:'학생2',children_prayer:'어린이'}];
const plan=(opts={})=>createSchedule({types,calendar,services:[],now,...opts});
const Friday={from:'2027-01-01',weeks:['regular','regular','regular','regular','regular'],dates:{'2027-01-01':'skip','2027-01-08':'district-union'}};
const configured=types.map(t=>t.id==='fri'?{...t,config:{fridayScheduleV1:Friday}}:t);
for(let i=0;i<365;i++){
 const day=Date.UTC(2027,0,1)+i*86400000;
 const expected=plan({now:day}).targets.map(t=>t.typeId==='friday'&&t.date==='2027-01-08'?{...t,alias:'구역연합예배',title:'',sourceRef:{friday_variant:'district-union',friday_variant_name:'구역연합예배',friday_template:'friday_prayer'}}:t);
 assert.deepEqual(plan({now:day,types:configured}).targets,expected);
}
const wedTypes=structuredClone(configured);
wedTypes.find(t=>t.id==='wed').config.worshipPlansV1=[{from:'2027-02-01',firstWeekAlias:'온세대 월삭예배',firstWeekTemplate:'monthly'}];
const feb=plan({types:wedTypes,now:Date.parse('2027-02-01')});
const wedResult=await feb.build(feb.missing.find(t=>t.typeId==='wednesday'));
assert.equal(wedResult.service.service_type_id,'wed');
assert.equal(wedResult.service.source_ref.order_template,'monthly');
assert.equal(wedResult.service.service_alias,'온세대 월삭예배');
const override=structuredClone(configured);
override.find(t=>t.id==='fri').config.fridayScheduleV1.dates['2027-01-08']='3355';
assert(plan({types:override}).targets.some(t=>t.sourceRef?.friday_variant==='3355'));
const sunday=plan({types:configured});
assert.equal(sunday.missing.length,10);
assert(sunday.targets.some(x=>x.typeId==='friday'&&x.sourceRef?.friday_variant==='district-union'&&x.date==='2027-01-08'));
const annualPlans={2027:{special:[{weekday:0,week:1,contains:'연합',all:true,skip:['young-adult']},{date:'2027-01-08',friday:'3355'}]}};
const custom=plan({annualPlans,calendar:[{...calendar[0],church_schedule:'연합'}]});
assert(!custom.targets.some(x=>x.typeId==='young-adult'));
assert.equal(custom.targets.find(x=>x.typeId==='sunday-main').sourceRef.sunday_main_variant,'all_generations');
assert.equal(custom.targets.find(x=>x.typeId==='friday').alias,'삼삼오오예배');
assert.deepEqual(plan({annualPlans:{2027:{...annualPlans[2027],features:{special:false}}}}).targets,plan().targets);
assert.equal(plan({annualPlans:{2027:{features:{autoCreate:false}}}}).targets.length,0);
const all=plan({calendar:[{...calendar[0],church_schedule:'온세대 찬양예배, 청년부 야외예배'}]});
assert(!all.targets.some(x=>['children','youth','young-adult'].includes(x.typeId)));
assert.equal(all.targets.find(x=>x.typeId==='sunday-main').sourceRef.sunday_main_variant,'all_generations');
assert(!plan({now:Date.parse('2027-01-03T06:00Z')}).targets.some(x=>x.date==='2027-01-03'));
assert(plan({now:Date.parse('2026-08-18')}).targets.some(x=>x.sourceRef?.friday_variant==='3355'));
assert(plan({now:Date.parse('2026-09-21')}).targets.some(x=>x.sourceRef?.friday_variant==='district-union'));
assert(plan({now:Date.parse('2026-12-22')}).targets.some(x=>x.alias==='성탄예배'));
assert(!plan({now:Date.parse('2026-12-30')}).targets.some(x=>x.date==='2027-01-01'));
const bundle=await build({entryPoints:['scheduled-gateway.mjs'],bundle:true,format:'esm',platform:'node',write:false});
const settings={OPERATIONS_INDEX:'1',CUTOVER:'active',ROLLBACK_CAPTURE:'1',BULLETIN_CLOCK:'1',WORSHIP_AUTOMATION:'server'};
for (const [runTrigger,indexMode] of [[false,'off'],[false,'build'],[false,'1'],[true,'1']]) {
const bindings={...settings,WORSHIP_LIST:indexMode};
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'cron',modules:true,
  script:bundle.outputFiles[0].text,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
  bindings,d1Databases:['APP']}]}));
try {
 const APP=await mf.getD1Database('APP','cron'), env={APP,...bindings};
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const store=api({APP});
 const seed=(kind,label,body,id=body.id)=>store.save({kind,id,body,label,sortKey:body.service?.service_date||'',expected:0,device:'fixture',requestId:randomUUID()});
 for(const row of configured)await seed('template','mindex_worship_service_types',row);
 await seed('calendar','mindex_sunday_calendar',calendar[0]);
 const manual={id:randomUUID(),service_type_id:'sun_1st',service_date:'2027-01-03',title:'보존'};
 const prior={id:randomUUID(),service_type_id:'young_adult',service_date:'2026-12-27'};
 await seed('worship','',{service:manual,sections:[],elements:[]},manual.id);
 const section=randomUUID();
 await seed('worship','',{service:prior,sections:[{id:section,service_id:prior.id,section_key:'announcements'}],
   elements:[{id:randomUUID(),section_id:section,body:'이전 공지',element_type:'body',config:{}}]},prior.id);
 const day=new Date(Date.now()+9*3600000);
 for(let i=0;i<15;i++){
   if(day.getUTCDay()===0&&day.toISOString().slice(0,10)!==calendar[0].date)
     await seed('calendar','mindex_sunday_calendar',{id:randomUUID(),date:day.toISOString().slice(0,10)});
   day.setUTCDate(day.getUTCDate()+1);
 }
 await installBulletinClock(APP);
 await beginRollbackWindow(APP);
 for(const file of ['operations.sql','policy.sql']){
   const sql=await readFile(file,'utf8');
   await APP.batch(sql.replace(/^--.*$/gm,'').split(/;\n(?=CREATE |INSERT |$)/).filter(x=>x.trim()).map(s=>APP.prepare(s)));
 }
 await APP.prepare('INSERT INTO ops_policy VALUES(?,?)').bind(2027,JSON.stringify({features:{styles:false},waitingVideos:{spring:"https://example.org/s.mp4"},closing:{url:"https://example.org/2027.jpg"}})).run();
 const count=table=>APP.prepare('SELECT count(*) n FROM '+table).first('n');
 const indexed=indexMode!=='off';
 if(indexed){
   await APP.prepare((await readFile('worship-list.sql','utf8')).trim()).run();
   await backfillWorshipList(APP);
 }
 async function verifyList(){
   if(!indexed)return;
   const expected=await count("heads WHERE kind='worship'");
   assert.equal(await count('worship_list'),expected);
   assert.equal(await count(`worship_list w JOIN heads h ON h.id=w.id AND h.kind='worship'
     WHERE h.revision=w.revision AND json_extract(w.summary,'$.id')=w.id`),expected);
 }
 await verifyList();
 if(runTrigger){
   const worker=await mf.getWorker('cron');
   const execution=await worker.scheduled();
   assert.equal(execution.outcome,'ok');
   assert.equal((await runSchedule(env,Date.now())).slots.length,0);
   assert((await count('worship_replay'))>0);
   await verifyList();
   continue;
 }
 const before=await count('revisions');
 await assert.rejects(runSchedule({...env,CUTOVER:'preflight'},now),/CLOSED/);
 const preview=await runSchedule({...env,WORSHIP_AUTOMATION:'preview'},now);
 assert.equal(preview.slots.length,9);
 assert(preview.slots.every(x=>x.status==='preview'),JSON.stringify(preview));
 assert.equal(await count('revisions'),before);
 assert.equal(await count('recovery'),0);
 const snapshot=await APP.prepare('SELECT epoch,tick,n FROM bulletin_clock CROSS JOIN reverse_direct_count').first();
 const draft=await sunday.build(sunday.missing[0]);
 for(const stale of [{policyRevision:0},{tick:snapshot.tick+1},{n:snapshot.n+1},{epoch:'other'}]){
   const req={protocolVersion:1,requestId:randomUUID(),...prepareWorshipRowsCreate(draft)};
   await assert.rejects(worship(api({...env,scheduleClock:{...snapshot,...stale}}),req,true,checkDocument),
     asyncError=>asyncError instanceof Response && asyncError.status===400);
   assert.equal(await count('revisions'),before);
   assert.equal(await count('recovery'),0);
   assert.equal(await count('worship_replay'),0);
   await verifyList();
 }
 const reports=await Promise.all([runSchedule(env,now),runSchedule(env,now)]);
 await runSchedule(env,now);
 assert.equal((await runSchedule(env,now)).slots.length,0,JSON.stringify(reports));
 assert.equal(await count('worship_replay'),9);
 await verifyList();
 assert.equal(await count('revisions'),before+9);
 assert.deepEqual((await store.read('worship',manual.id)).body.service,manual);
 const rows=await store.readMany('worship',await store.list('worship'));
 const district=rows.find(x=>x.service.service_type_id==='fri');
 assert.equal(district.service.service_alias,'구역연합예배');
 assert.equal(district.service.source_ref.mindexServiceDocument.serviceAlias,'구역연합예배');
 assert.equal(district.service.source_ref.friday_variant,'district-union');
 const youth=rows.find(x=>x.service.service_type_id==='young_adult'&&x.service.service_date==='2027-01-03');
 assert(youth.elements.some(e=>e.person==='테스트 청년'));
 assert(youth.elements.some(e=>e.body==='이전 공지'));
 assert(rows.find(x=>x.service.service_type_id==='children').elements.some(e=>e.element_type==='video'));
 const headers={origin:'https://min-dex.github.io','content-type':'application/json','x-mindex-write':'1'};
 const url='https://fixture.invalid/rest/v1/';
 const response=await mf.dispatchFetch(url+'mindex_worship_service_types?select=id,config',{headers});
 assert.equal(response.status,200);
 const typeRows=await response.json();
 assert(typeRows.every(x=>x.server_schedule===true));
 assert.equal(typeRows[0].annual_plans[2027].features.styles,false);
 assert.equal(typeRows[0].annual_plans[2027].waitingVideos.spring,"https://example.org/s.mp4");
 assert.equal(typeRows[0].annual_plans[2027].closing.url,"https://example.org/2027.jpg");
 const blocked=await mf.dispatchFetch(url+'rpc/create_worship_service_v1',{headers,method:'POST',
   body:JSON.stringify({req:{serviceId:randomUUID(),metadataPatch:{source_ref:{auto_generated:true}}}})});
 assert.equal(blocked.status,409);
 assert.equal(await count('recovery'),0);
 await APP.prepare('UPDATE reverse_window SET sealed=1').run();
 await assert.rejects(runSchedule(env,now),/CLOSED/);

} finally {await mf.dispose()}
}
console.log('PASS Worker scheduled event, KST, 365 calendar days, dry run, concurrent D1, manual preservation, departments, replay, gateway handoff and seal');
