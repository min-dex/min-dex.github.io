import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {api,backfillWorshipList} from './api.mjs';
import gateway from './edge-gateway.mjs';

export async function checkList(APP){
 await APP.prepare((await readFile('worship-list.sql','utf8')).trim()).run();
 const old=api({APP}),current=api({APP,WORSHIP_LIST:'1'});
 const id=i=>'service-'+String(i).padStart(3,'0');
 const change=(i,expected=0)=>({kind:'worship',id:id(i),expected,body:{
  service:{id:id(i),service_date:'2027-01-'+String(i%28+1).padStart(2,'0'),service_type_id:['type_1','type-1','type1','type10','type'][i%5],
   title:'title '+i,save_revision:i?expected+1:0,source_ref:i===0?null:{label:'kept',
    mindexServiceDocument:{sourceText:'test '.repeat(3000)},mindexServiceDocumentHistory:null}},
  slides:Array.from({length:100},(_,j)=>({id:j,text:'fixture '+i+' '+j}))}});
 for(let i=0;i<236;i+=10)await old.atomic('fixture','batch'+i,'0'.repeat(64),
  Array.from({length:Math.min(10,236-i)},(_,j)=>change(i+j)),{});
 const calls=[];
 const measured={prepare(sql){
  const stmt=APP.prepare(sql);
  return {bind(...args){const bound=stmt.bind(...args);return {async all(){
   const result=await bound.all();
   calls.push([result.meta.rows_read,result.meta.rows_written,sql.includes('hex(r.payload)')]);
   return result;
  }}}};
 }};
 const read=async (query,enabled=true,db=APP)=>{
  const response=await gateway.fetch(new Request('https://qa.invalid/rest/v1/mindex_worship_services'+query,
   {headers:{origin:'https://min-dex.github.io'}}),{APP:db,CUTOVER:'active',ROLLBACK_CAPTURE:'1',WORSHIP_LIST:enabled?'1':'0'});
  assert.equal(response.status,200);
  return response.json();
 };
 const list='_list?select=id,service_type_id,service_date,service_date_end,title,worship_leader,praise_leader,notes,created_at,status,source_ref,service_alias,has_service_document,has_service_document_history&order=service_date.asc,service_type_id.asc&limit=1000';
 const baseline=await read(list,false);
 assert.equal(baseline.length,236);
 const reference=rows=>[...rows].sort((a,b)=>a.service_date.localeCompare(b.service_date)||a.service_type_id.localeCompare(b.service_type_id));
 assert.deepEqual(baseline,reference(baseline));

 assert.equal(baseline.find(s=>s.id===id(0)).has_service_document,null);
 assert.equal(baseline.find(s=>s.id===id(1)).has_service_document_history,true);
 assert.deepEqual(baseline.find(s=>s.id===id(1)).source_ref,{label:'kept'});
 assert.equal(await backfillWorshipList(APP),236);
 assert.deepEqual(await read(list),baseline);
 for(const mode of [false,true]){
  calls.length=0;
  assert.deepEqual(await read(list,mode,measured),baseline);
  if(mode)assert.equal(calls.length,1);
  assert.equal(calls.some(c=>c[2]),!mode);
  assert(calls.every(c=>c[1]===0));
  console.log('index',mode,'D1 statements',calls.length,'rows read',calls.reduce((n,c)=>n+c[0],0));
 }
 assert.deepEqual(await read('?select=id&limit=1'),[{id:id(0)}]);
 assert.deepEqual(await read('?select=id,save_revision&id=in.(service-000,service-002)'),[{id:id(0),save_revision:0},{id:id(2),save_revision:1}]);
 assert.deepEqual(await read('?id=eq.service-001'),[change(1).body.service]);
 const filtered='_list?service_date=gte.2027-01-25&offset=2&limit=5&order=id.desc';
 assert.deepEqual(await read(filtered),await read(filtered,false));
 if(process.env.MEASURE_LIST){
  const times=[[],[]],cpu=[[],[]];
  for(let i=0;i<40;i++)for(const mode of [i%2,1-i%2]){
   const start=performance.now(),before=process.threadCpuUsage();
   assert.equal((await read(list,!!mode)).length,236);
   const elapsed=process.threadCpuUsage(before);
   cpu[mode].push((elapsed.user+elapsed.system)/1000);
   times[mode].push(performance.now()-start);
  }
  for(const [label,pair] of [['wall',times],['Node thread CPU',cpu]]){
   console.log(label,'local ms [median,p95,max,over10] old/new',pair.map(t=>{
    t.sort((a,b)=>a-b);return [(t[19]+t[20])/2,t[37],t[39],t.filter(x=>x>10).length];
   }));
  }
 }
 const edit=change(1,1);
 edit.body.service.title='saved';
 edit.body.service.service_type_id='온세대';
 const save={...edit,device:'qa',label:'edit',requestId:'edit1'};
 assert.equal((await current.save(save)).revision,2);
 assert((await current.save(save)).replayed);
 assert.equal((await current.save({...save,requestId:'lose',body:change(1).body})).error,'REVISION_CONFLICT');
 assert.equal((await read('_list?id=eq.service-001'))[0].title,'saved');
 const mixed=await read(list);assert.deepEqual(mixed,reference(mixed));
 await api({APP,WORSHIP_LIST:'build'}).atomic('fixture','staged','3'.repeat(64),[change(3,1)],{});
 assert.equal(await APP.prepare("SELECT revision FROM worship_list WHERE id='service-003'").first('revision'),2);
 await old.atomic('fixture','older','1'.repeat(64),[change(1,2)],{});
 assert.deepEqual(await read(list),await read(list,false));
 assert((await current.save(save)).replayed);
 assert.equal(await current.recover('qa','worship',id(1),'edit1'),null);
 assert((await current.recover('qa','worship',id(1),'lose')).body);
 assert.deepEqual(await read('?select=id,save_revision&id=in.(service-001)'),[{id:id(1),save_revision:3}]);
 await current.atomic('fixture','drop','2'.repeat(64),[{...change(1,3),body:null},change(2,1)],{});
 assert.equal(await APP.prepare("SELECT revision FROM worship_list WHERE id='service-001'").first(),null);
 assert.deepEqual(await read(list),await read(list,false));
 console.log('PASS worship list backfill, filters, receipts, CAS, legacy edit, delete');
}
