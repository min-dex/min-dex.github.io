import {createHash,randomBytes,randomUUID,randomInt} from 'node:crypto';
const hash=v=>createHash('sha256').update(String(v)).digest('hex');
const token=()=>randomBytes(32).toString('hex');
export const bad=error=>({ok:false,error}),ok=extra=>({ok:true,...extra});
const visible=({id,title,device,position})=>({id,title,device,position});
const handshake=({id,secret})=>({id,secret});
const live=(o,now)=>o?.title&&o.seen>now-10000;
export const valid=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const remove=(list,filter)=>list.filter(x=>!filter(x));
export function apply(s,method,p,now,matches){
 const {p_action:action,p_output:target,p_request:req,p_token:t,p_code:code}=p;
 s.sessions=s.sessions.filter(x=>x.end>now);
 s.outputs=s.outputs.filter(o=>o.seen>now-86400000);
 for(const o of s.outputs){
  o.links=o.links.filter(l=>l.end>now&&s.sessions.some(x=>x.owner===l.owner));
  if(o.guest?.end<=now)o.guest=null;
 }
 s.reserved=s.reserved.filter(x=>x.end>now);
 const active=s.outputs.filter(o=>live(o,now)).sort((a,b)=>b.seen-a.seen);
 if(method==='outputs')return ok({outputs:active.map(visible)});
 if(method==='entry'||method==='admin_login'){
  const entry=method==='entry',value=entry?code:p.p_pin;
  if(entry){
   if(!s.budget||s.budget.end<=now)s.budget={end:now+60000,count:0};
   if(++s.budget.count>5)return bad('rate_limited');
   if(typeof value!=='string'||!/^\d{4}$/.test(value))return bad('invalid_code');
   if(!matches(value))return ok({kind:'guest'});
  }
  if(s.lock>now)return bad('locked');
  if(typeof value!=='string'||value.length>32||!matches(value)){
   if(++s.failures>=5){s.lock=now+900000;s.failures=0}
   return bad('invalid_pin');
  }
  s.failures=0;
  if(s.sessions.length>=20)return bad('busy');
  const valueToken=token();
  s.sessions.push({owner:hash(valueToken),end:now+28800000});
  return ok({kind:'admin',token:valueToken});
 }
 if(method==='output'&&action==='register'){
  if(s.outputs.length>=200||s.outputs.filter(o=>o.seen>now-30000).length>=20)return bad('busy');
  let value;
  for(let i=0;i<100;i++){
   const candidate=String(randomInt(10000)).padStart(4,'0');
   if(!matches(candidate)&&!s.reserved.some(r=>r.code===candidate)&&!s.outputs.some(o=>o.code===candidate)){value=candidate;break}
  }
  if(!value)return bad('busy');
  const id=randomUUID(),secret=token();
  s.outputs.push({id,owner:hash(secret),code:value,links:[],seen:now});
  s.reserved.push({code:value,end:now+86400000});
  return ok({id,token:secret,code:value});
 }
 if(!valid(t))return bad(method==='guest'?'invalid_code':'expired');
 const owner=hash(t);
 if(method==='output'){
  const o=s.outputs.find(x=>x.id===p.p_id&&x.owner===owner);
  if(!o)return bad('expired');
  if(action==='remove'){s.outputs=remove(s.outputs,x=>x===o);return ok()}
  if(action==='unlink'){o.links=remove(o.links,l=>l.id===p.p_ready);return ok()}
  if(action==='unlink_guest'){if(o.guest?.id===p.p_ready)o.guest=null;return ok()}
  if(action!=='tick')return bad('invalid');
  const info=p.p_info||{};
  Object.assign(o,{seen:now,title:String(info.title||'예배').slice(0,120),device:String(info.device||'송출 PC').slice(0,80),
    position:/^(?:[0-9]{1,6} \/ [0-9]{1,6}|송출 대기)$/.test(info.position)?String(info.position):'',multi:info.multiAdmin===true});
  for(const l of o.links)if(l.id===p.p_ready||Array.isArray(info.adminReady)&&info.adminReady.includes(l.id))l.ready=true;
  if(o.guest&&!o.guest.ready&&info.guestReady===o.guest.id){o.guest.ready=true;o.guest.end=now+28800000}
  const links=o.links.map(handshake);
  return ok({code:o.code,links,link:links[0]||null,guest:o.guest?handshake(o.guest):null});
 }
 const o=s.outputs.find(x=>x.id===target);
 if(method==='admin'){
  const session=s.sessions.find(x=>x.owner===owner);
  if(!session)return bad('expired');
  if(action==='logout'){
   s.sessions=remove(s.sessions,x=>x===session);
   for(const host of s.outputs)host.links=remove(host.links,x=>x.owner===owner);
   return ok();
  }
  if(action==='list')return ok({outputs:active.map(x=>({...visible(x),code:x.code}))});
  if(action==='disconnect'){if(o)o.links=remove(o.links,x=>x.owner===owner&&x.id===req);return ok()}
  if(action!=='connect'||typeof req!=='string'||!/^[-a-f0-9]{36}$/.test(req))return bad('invalid');
  if(!live(o,now))return bad('offline');
  let l=o.links.find(x=>x.id===req);
  if(l&&l.owner!==owner)return bad('busy');
  if(!l){
   if(o.links.length&&!o.multi)return bad('host_upgrade');
   if(o.links.length>=20)return bad('busy');
   l={id:req,owner,secret:token(),end:Math.min(session.end,now+30000)};
   o.links.push(l);
  }
  if(!l.ready)return ok({ready:false});
  l.end=session.end;
  return ok({ready:true,secret:l.secret});
 }
 if(method!=='guest')return bad('invalid');
 const linked=s.outputs.find(x=>x.guest?.owner===owner);
 if(action==='disconnect'){
  if(linked&&(!target||target===linked.id))linked.guest=null;
  return ok();
 }
 if(action!=='connect')return bad('invalid_code');
 if(!linked){
  if(!s.attempts||s.attempts.end<=now)s.attempts={count:0,end:now+60000};
  if(s.attempts.count>=5)return bad('rate_limited');
  s.attempts.count++;
 }
 const host=linked||active.find(x=>x.code===code);
 if(!host||target&&target!==host.id)return bad('invalid_code');
 if(!live(host,now))return bad('offline');
 if(host.guest&&host.guest.owner!==owner)return bad('busy');
 host.guest??={owner,id:randomUUID(),secret:token(),end:now+30000};
 return ok({output:host.id,...(host.guest.ready?{ready:true,secret:host.guest.secret}:{ready:false})});
}

export function monitor(state,method,{p_token:t,p_status:status},now){
 state.reporters=(state.reporters||[]).filter(r=>r.end>now);
 if(method==='presence')return state.reporters.filter(r=>r.status&&r.seen>=now-180000)
  .sort((a,b)=>b.seen-a.seen||a.id.localeCompare(b.id))
  .map(({id,seen,status})=>({id,last_seen:new Date(seen).toISOString(),status}));
 if(method==='register'){
  if(state.reporters.length>=100)return null;
  const secret=token();
  state.reporters.push({id:randomUUID(),owner:hash(secret),end:now+86400000});
  return secret;
 }
 if(!valid(t)||!status||typeof status!=='object'||Array.isArray(status)||new TextEncoder().encode(JSON.stringify(status)).length>2000)return false;
 const owner=hash(t),row=state.reporters.find(r=>r.owner===owner);
 if(!row)return false;
 const clean={name:String(status.name??'').slice(0,60),os:String(status.os??'').slice(0,30),
  browser:String(status.browser??'').slice(0,30),output:status.output===true};
 if(now-row.seen<10000&&JSON.stringify(clean)===JSON.stringify(row.status))return true;
 Object.assign(row,{seen:now,status:clean});
 return true;
}
