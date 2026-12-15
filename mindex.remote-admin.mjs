import {openRemote} from './mindex.remote-session.mjs?v=17';
const messages={rate_limited:'입력 횟수가 많아요. 1분 뒤 다시 입력해 주세요.',invalid_code:'숫자 4자리를 확인해 주세요.',expired:'관리자 접속이 만료됐어요. PIN을 다시 입력해 주세요.',invalid_pin:'PIN을 확인해 주세요.',locked:'입력 횟수를 초과했어요. 15분 뒤 다시 시도해 주세요.',offline:'송출 PC의 응답이 없어요.',busy:'이미 연결 중이에요. 기존 연결을 종료한 뒤 다시 선택해 주세요.',host_upgrade:'송출 PC를 새로고침하면 관리자 여러 대를 연결할 수 있어요.',unavailable:'관리자 연결을 아직 사용할 수 없어요.'};
export async function adminRpc(client,name,args){
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),5000);
 try{
  let request=client.rpc(name,args);if(request.abortSignal)request=request.abortSignal(abort.signal);
  const result=await Promise.race([request,new Promise((_,reject)=>abort.signal.addEventListener('abort',()=>reject(Error('연결 확인 시간이 지났어요.')),{once:true}))]);
  if(result?.error)throw Error('서버에 연결할 수 없어요.');
  if(!result?.data?.ok){const e=Error(messages[result?.data?.error]||'연결을 확인할 수 없어요.');e.code=result?.data?.error;throw e;}
  return result.data;
 }finally{clearTimeout(timer);}
}
export const relayRegistration=secret=>({secret,code:'',revoke:async()=>{}});

export function createOutputRegistry(context,{interval=2000,onUpdate=()=>{}}={}){
 let record=null,busy=false,closed=false,paused=false,retryAt=0;
 const update=()=>onUpdate({code:record?.code||'',connected:!!record&&[...record.guest.values()].some(slot=>slot.session?.connected),available:!!record&&record.seen>0&&performance.now()-record.seen<6000});
 function rememberClosed(r,kind,id){r.closedLinks.add(kind+':'+id);}
 function stopSlot(r,kind,id){
  const slots=r[kind];
  for(const [key,slot] of [...slots])if(id===undefined||id===key){slots.delete(key);rememberClosed(r,kind,key);void slot.session?.end();}
 }
 function remove(old){
  if(!old)return;stopSlot(old,'admin');stopSlot(old,'guest');
  void adminRpc(old.client,'mindex_remote_output',{p_action:'remove',p_id:old.id,p_token:old.token}).catch(()=>{});
 }
 async function syncSlots(r,c,kind,links){
  const current=new Set(links.map(link=>link.id));
  // Retain failed revocations until a fresh server response confirms removal.
  for(const key of r.closedLinks)if(key.startsWith(kind+':')&&!current.has(key.slice(kind.length+1)))r.closedLinks.delete(key);
  for(const id of r[kind].keys())if(!current.has(id))stopSlot(r,kind,id);
  for(const link of links)await syncSlot(r,c,kind,link);
 }
 async function syncSlot(r,c,kind,link){
  if(paused||closed)return;
  if(link&&r.closedLinks.has(kind+':'+link.id)){await adminRpc(r.client,'mindex_remote_output',{p_action:kind==='guest'?'unlink_guest':'unlink',p_id:r.id,p_token:r.token,p_ready:link.id});return;}
  if(!link||r[kind].has(link.id))return;
  const slot={id:link.id,session:null};r[kind].set(link.id,slot);
  const a=kind==='guest'?(r.guestAdapter||r.adapter):r.adapter;
  slot.session=await openRemote({client:c.client,host:true,registration:relayRegistration(link.secret),
   read:()=>{const current=context();const s=a.read();return {...s,live:s.live&&current?.key===r.key&&current?.client===r.client,allowed:r.recovering||performance.now()-r.seen>=6000?[]:s.allowed};},
   browse:options=>{if(r.recovering||performance.now()-r.seen>=6000)return null;return a.browse?.(options);},
   execute:(action,target)=>{if(r.recovering||performance.now()-r.seen>=6000)throw Error('송출 연결을 확인 중입니다.');return a.execute(action,target);},onStatus:update,onClose:()=>{
    rememberClosed(r,kind,slot.id);if(r[kind].get(slot.id)===slot)r[kind].delete(slot.id);update();
    void adminRpc(r.client,'mindex_remote_output',{p_action:kind==='guest'?'unlink_guest':'unlink',p_id:r.id,p_token:r.token,p_ready:link.id}).catch(()=>{});
   }});
  if(paused||closed||record!==r||r[kind].get(slot.id)!==slot)slot.session.close();
 }
 async function tick(scheduled=false){
  if(busy||closed||paused||Date.now()<retryAt)return;busy=true;
  try{
   const c=context();
   if(record&&(!c||record.key!==c.key||record.client!==c.client)){const old=record;record=null;remove(old);update();}
   if(!c)return;
   if(!record){
    const r=await adminRpc(c.client,'mindex_remote_output',{p_action:'register'});
    const fresh=context();
    const next={...r,client:c.client,key:c.key,adapter:c.adapter,guestAdapter:c.guestAdapter,admin:new Map(),guest:new Map(),closedLinks:new Set(),seen:0};
    if(closed||fresh?.key!==c.key||fresh?.client!==c.client){remove(next);return;}
    record=next;update();if(paused)return;
   }
   const r=record;
   // Only skip alternate timer polls after a healthy, unchanged idle report.
   const idle=c.standby===true&&!r.recovering&&!r.admin.size&&!r.guest.size;
   const signature=idle?JSON.stringify(c.info):null;
   if(scheduled&&interval===2000&&idle&&r.idleReport===signature&&performance.now()-r.seen<3000){
    r.idleReport=null;return;
   }
   r.idleReport=null;
   const value=await adminRpc(c.client,'mindex_remote_output',{p_action:'tick',p_id:r.id,p_token:r.token,p_info:{...c.info,multiAdmin:true,adminReady:[...r.admin.values()].filter(s=>s.session?.listening).map(s=>s.id),guestReady:[...r.guest.values()].find(s=>s.session?.listening)?.id||null},p_ready:[...r.admin.values()].find(s=>s.session?.listening)?.id||null});
   if(closed||paused||record!==r)return;
   r.seen=performance.now();r.code=value.code||r.code;
   await syncSlots(r,c,'admin',value.links||(value.link?[value.link]:[]));await syncSlots(r,c,'guest',value.guest?[value.guest]:[]);
   if(idle&&!value.link&&!value.links?.length&&!value.guest)r.idleReport=signature;
   if(r.recovering){r.recovering=false;for(const kind of ['admin','guest'])for(const slot of r[kind].values())slot.session?.refresh();}
   update();
  }catch(e){
   if(record){record.recovering=true;for(const kind of ['admin','guest'])for(const slot of record[kind].values())slot.session?.suspend();}
   if(e.code==='expired'){const old=record;record=null;remove(old);}
   // A short outage must not create a replacement output/code. Retry the same owner.
   update();retryAt=Date.now()+3000;
  }finally{busy=false;}
 }
 const poll=()=>tick(true);
 let timer=setInterval(poll,interval);void tick();
 return {notify(){if(!paused&&!closed&&record)for(const kind of ['admin','guest'])for(const slot of record[kind].values())slot.session?.notify();},close(){closed=true;clearInterval(timer);const old=record;record=null;remove(old);update();},tick,
  suspend(){paused=true;clearInterval(timer);if(record){record.recovering=true;for(const kind of ['admin','guest'])for(const slot of record[kind].values())slot.session?.suspend();}update();},
  resume(){if(closed||!paused)return;paused=false;timer=setInterval(poll,interval);return tick();},
  async disconnectGuest(){const r=record,s=r?.guest.values().next().value;if(!s)return;await s.session?.end();},
 };
}

// Shared public/admin directory presentation. A code is never returned without opt-in.
export function outputDirectorySummary(output={},showCode=false){
 const title=String(output.title||'예배');
 const position=String(output.position||'');
 const device=String(output.device||'').replace(position==='송출 대기'?/ · 송출 대기$/:/$^/,'');
 const slide=/^\d+\s*\/\s*\d+$/.test(position)?`슬라이드 ${position}`:position;
 const code=showCode&&/^\d{4}$/.test(output.code)?String(output.code):'';
 return {title,detail:[device,slide].filter(Boolean).join(' · '),code};
}
