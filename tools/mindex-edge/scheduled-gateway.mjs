import {maintain} from './maintenance.mjs';
// Private Cron Trigger only. The public fetch surface remains the existing gateway.
import {gatewayFetch} from './edge-gateway.mjs';
import {api} from './api.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {overlay} from './direct.mjs';
import {worship,heads,bodies} from './bridge.mjs';
import {checkDocument} from './document-check.mjs';
import {prepareWorshipRowsCreate} from '../../mindex.worship-atomic-client.mjs';
import {createSchedule} from './worship-schedule.mjs';

function slotId({typeId,date,alias}) {
  // One stable UUID per automatic slot. Never replace a manual service or
  // recreate a previously deleted scheduler-owned slot.
  const bytes=createHash('sha256').update(JSON.stringify(['mindex-schedule-v1',date,typeId,typeId==='special'?alias:''])).digest();
  bytes[6]=(bytes[6]&15)|128;
  bytes[8]=(bytes[8]&63)|128;
  return [0,4,6,8,10].map((i,k)=>bytes.subarray(i,[4,6,8,10,16][k]).toString('hex')).join('-');
}

async function clock(db) {
  const row=await db.prepare('SELECT epoch,tick,n,sealed FROM bulletin_clock CROSS JOIN reverse_direct_count CROSS JOIN reverse_window WHERE slot=1').first();
  if(!row?.epoch||row.sealed!==0)throw Error('SCHEDULER_CLOSED');
  return row;
}

export async function runSchedule(env,now) {
  const active=env.WORSHIP_AUTOMATION==='server';
  if(!active&&env.WORSHIP_AUTOMATION!=='preview')return {mode:'off'};
  if(env.CUTOVER!=='active'||env.ROLLBACK_CAPTURE!=='1'||env.BULLETIN_CLOCK!=='1')throw Error('SCHEDULER_CLOSED');
  const stamp=await clock(env.APP);
  const db=api(env);
  if(db.policyEnabled)stamp.policyRevision=await env.APP.prepare('SELECT coalesce(max(revision),0) AS v FROM ops_history').first('v');
  const annualPlans=await db.operationsPolicy();
  const typeKeys=(await heads(db,'template')).filter(h=>h.label==='mindex_worship_service_types');
  const types=await overlay(env.APP,'mindex_worship_service_types',await bodies(db,'template',typeKeys));
  const calendar=await overlay(env.APP,'mindex_sunday_calendar',await bodies(db,'calendar',await heads(db,'calendar')));
  const worshipKeys=await heads(db,'worship');
  // Imported rows have a service date in sort_key. Always check undated
  // heads (including old edits). Read older archives only for ministry copy.
  const today=new Date(now+9*3600000).toISOString().slice(0,10);
  const older=h=>/^\d{4}-\d{2}-\d{2}$/.test(h.sort_key)&&h.sort_key<today;
  const services=await bodies(db,'worship',worshipKeys.filter(h=>!older(h)),true);
  const snapshot={types,calendar,services,now,annualPlans,
    readPrevious:async id=>(await db.read('worship',id,worshipKeys.find(h=>h.id===id).revision)).body};
  const schedule=createSchedule(snapshot);
  if(schedule.missing.some(target=>schedule.isDepartment(target))){
    const historic=worshipKeys.filter(older).reverse();
    for(let i=0;i<historic.length;i+=32){
      schedule.includeEarlier(await bodies(db,'worship',historic.slice(i,i+32),true));
      if(schedule.hasPriorSince(historic[Math.min(i+31,historic.length-1)].sort_key))break;
    }
  }
  const report={mode:env.WORSHIP_AUTOMATION,existing:schedule.targets.length-schedule.missing.length,slots:[]};
  for(const target of schedule.missing) {
    const slot={date:target.date,type:target.typeId};
    report.slots.push(slot);
    try {
      const id=slotId(target);
      if(await db.read('worship',id)) {slot.status='retired';continue}
      const draft=await schedule.build(target,id);
      const req={protocolVersion:1,singleSongProtocol:1,requestId:randomUUID(),...prepareWorshipRowsCreate(draft)};
      // Dry runs pass through the same row expansion and document validation.
      const writer=active?api({...env,scheduleClock:stamp}):{save:async()=>({revision:1,replayed:false})};
      await worship(writer,req,true,checkDocument);
      if(active)stamp.tick++;
      slot.status=active?'created':'preview';
    } catch {
      slot.status='failed';
      const current=await clock(env.APP);
      if(current.epoch!==stamp.epoch||current.tick!==stamp.tick||current.n!==stamp.n) {
        report.stale=true;
        break;
      }
    }
  }
  return report;
}

export default {
  fetch(req,env) {
    return gatewayFetch(req,env,env.WORSHIP_AUTOMATION==='server'&&env.BULLETIN_CLOCK==='1');
  },
  async scheduled(event,env) {
    if(event?.cron==='*/5 * * * *'){
      if(env.OPERATIONS_INDEX!=='1')return;
      if(env.CUTOVER!=='active'||env.ROLLBACK_CAPTURE!=='1')throw Error('MAINTENANCE_CLOSED');
      console.log(JSON.stringify(await maintain(env)));
      return;
    }
    // Delayed retries re-plan against the current clock and committed rows.
    const report=await runSchedule(env,Date.now());
    console.log(JSON.stringify(report));
    if(report.slots?.some(s=>s.status==='failed'))throw Error('SCHEDULE_INCOMPLETE');
  },
};
