// Isolated remote preview only. Synthetic mailbox, no real addresses or accounts.
import {createHash,randomBytes} from 'node:crypto';
import gateway from './ext/external.mjs';
import Catalog from './ext/worker.mjs';
import {issue,renew,revoke} from './ext/access.mjs';
import {video} from './lab-video.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const random=()=>randomBytes(32).toString('hex');
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
const deny=(status=401)=>json({message:'denied',error:'denied'},status);
const mail='admin@example.invalid';
const viewer='viewer@example.invalid';
const admin={id:'fcd39610-2520-4ef7-8e43-5505c3060ffd',email:mail,role:'authenticated',aud:'authenticated'};
const profile=id=>id===1?admin:{...admin,id:'7057610a-9b84-40c8-b62c-f2540acaef83',email:viewer};
const account=email=>email===mail?1:email===viewer?2:0;
export default {async fetch(req,e){
 const scope=e.TEST_SCOPE,path=new URL(req.url).pathname;
 if(!e.LAB_KEY||req.headers.get('x-lab-key')!==e.LAB_KEY||!(/^[a-f0-9]{32}$/.test(scope))||!(Date.now()<Number(e.TEST_END)))return deny();
 const wrap=db=>({prepare:q=>db.prepare(q.replace(/\b(external_grants|api_\w+|heads|sessions)\b/g,'lab_'+scope+'_$1'))});
 const APP=wrap(e.APP),ACCESS=wrap(e.ACCESS),TENANT_ID='demo';
 const db=(q,...a)=>ACCESS.prepare(q).bind(...a);

 const api={ACCESS,TENANT_ID};
 if(path==='/ready')return json({n:1});
 if(path.startsWith('/v1/praise/')){
  const STORE={read:async(kind,id)=>({revision:1,body:{id,revision:1,metadata:{title:'Fixture'},content:{forms:[{label:'Verse 1',lyrics:'fixture-lyrics'}]}}})};
  const CATALOG={read:(...args)=>Catalog.prototype.read.call({env:{APP,TENANT_ID,STORE}},...args)};
  return gateway.fetch(new Request('https://api.example'+path+new URL(req.url).search,{method:req.method,headers:req.headers}),{...api,CATALOG,API_ORIGIN:'https://api.example',WEB_ORIGINS:'https://score.example'});
 }
 const media=path.startsWith('/storage/v1/object/');
 if(media&&['GET','HEAD'].includes(req.method))return video(req,e);
 if(req.headers.get('apikey')!=='mindex-local-adapter')return deny();
 const post=req.method==='POST';
 const auth=req.headers.get('authorization')||'';
 const now=Date.now();
 if(post&&path==='/auth/v1/otp'){
  const id=account((await req.json()).email);
  if(!id)return deny(403);
  await db('INSERT OR IGNORE INTO sessions(id,otp,expires) VALUES(?,?,?)',id,id===1?e.OTP_HASH:e.VIEWER_HASH,now+120000).run();
  return json({});
 }
 if(post&&(path==='/auth/v1/verify'||path==='/auth/v1/token')){
  const body=await req.json(),login=path.endsWith('/verify');
  if(login&&(!account(body.email)||body.type!=='email'))return deny();
  const token=login?body.token:body.refresh_token;
  if(typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token))return deny();
  const access=random(),refresh=random();
  const id=login?account(body.email):(await db('SELECT id FROM sessions WHERE refresh=?',hash(token)).first())?.id;
  if(!id)return deny();
  const ttl=id===1?300:5;
  const r=await db('UPDATE sessions SET otp=NULL,access=?,refresh=?,expires=?,access_end=? WHERE id=? AND '+(login?'otp':'refresh')+'=? AND expires>?',hash(access),hash(refresh),now+600000,now+ttl*1000,id,hash(token),now).run();
  return r.meta.changes?json({access_token:access,refresh_token:refresh,expires_in:ttl,token_type:'bearer',user:profile(id)}):deny();
 }
 if(!/^Bearer [a-f0-9]{64}$/.test(auth))return deny();
 const session=await db('SELECT id FROM sessions WHERE access=? AND access_end>?',hash(auth.slice(7)),now).first();
 if(!session)return deny();
 const user=profile(session.id);
 const owner={subject:user.id,client:'score'};
 if(path==='/auth/v1/user'&&req.method==='GET')return json(user);
 if(post&&path==='/auth/v1/logout'){
  await e.ACCESS.batch([db('UPDATE sessions SET access=NULL,refresh=NULL WHERE id=?',session.id),db('UPDATE external_grants SET revoked=? WHERE subject=?',now,user.id)]);
  return new Response(null,{status:204});
 }
 if(session.id!==1)return deny(403);
 if(media){
  const allowed=k=>typeof k==='string'&&k.startsWith('services/'+e.SERVICE+'/'+e.ELEMENT+'/');
  if(req.method==='DELETE'){
   const {prefixes}=await req.clone().json();
   if(!Array.isArray(prefixes)||prefixes.length!==1||!allowed(prefixes[0]))return deny(403);
  }else if(!allowed(path.slice('/storage/v1/object/mindex-worship-media/'.length)))return deny(403);
  return video(req,e);
 }
 if(post&&path==='/lab/grant'){
  const b=await req.json();
  if(b.action==='revoke')return json({count:await revoke(api,owner)});
  if(b.action==='renew')return json(await renew(api,{...owner,id:b.id,expires:b.expires}));
  if(b.action==='read'||b.action==='detail')return json(await issue(api,{...owner,lyrics:b.action==='detail'}));
 }
 return deny(403);
}};
