import assert from 'node:assert/strict';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {readFile} from 'node:fs/promises';
import {mirrorRevision} from './drain.mjs';
import {syncPublic} from './public-sync.mjs';
import {beginRollbackWindow} from './rollback.mjs';
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'isolated',modules:true,
 script:'export default {fetch(){return new Response(null,{status:404})}}',
 compatibilityDate:'2026-03-01',d1Databases:['APP']}]}));
try{
 const APP=await mf.getD1Database('APP','isolated');
 await APP.batch((await readFile('app.sql','utf8')).split(';').filter(x=>x.trim()).map(x=>APP.prepare(x)));
 const service={id:'demo',save_revision:1,title:'demo',service_date:'2026-12-20'};
 const data={mindex_worship_services:[service],mindex_bulletins:[{service_id:'demo',revision:1}],
 mindex_bulletin_monthly_schedules:[{month:'2026-12',revision:1}],mindex_bulletin_templates:[{template_key:'demo',revision:1}]};
 let changed=false;
 const client={from(t){return {select(){return this},order(){return this},eq(){return this},
 range(){return {data:data[t],count:data[t].length}},single(){return {data:data[t][0]}}}},
 rpc(){return {data:{service,revision:String(service.save_revision+Number(changed))}}}};
 const run=()=>syncPublic(client,APP,{apply:true});
 assert.equal((await syncPublic(client,APP)).worship.target,0);
 assert.equal((await run()).worship.changed,1);
 for(const s of Object.values(await run()))assert.equal(s.changed,0);
 const prior={...service,id:'legacy',save_revision:0};
 await mirrorRevision(APP,{kind:'worship',id:'legacy',revision:1,body:{service:prior,revision:'1'}});
 data.mindex_worship_services.push(prior);
 assert.equal((await run()).worship.offsetConflict,0);
 prior.save_revision=1;
 assert.equal((await syncPublic(client,APP)).worship.offsetConflict,1);
 await assert.rejects(run(),/missing/);
 prior.save_revision=0;
 service.save_revision=2;
 changed=true;await assert.rejects(run(),/source changed/);
 changed=false;assert.equal((await run()).worship.changed,1);
 data.mindex_bulletins=[];await assert.rejects(run(),/missing/);
 await beginRollbackWindow(APP);await assert.rejects(run(),/closed/);
 console.log('PASS sync 4 kinds, replay, concurrent change, deletion and rollback window protection');
}finally{await mf.dispose()}
