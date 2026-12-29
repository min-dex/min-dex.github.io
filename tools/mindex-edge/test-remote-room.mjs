import gateway from './device-access.mjs';
import assert from 'node:assert/strict';
import {randomBytes,randomInt} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {openRemote} from '../../mindex.remote-session.mjs';
import {remoteClient} from '../../mindex.edge-client.mjs';
import {spawn} from 'node:child_process';
const pin=String(randomInt(10000)).padStart(4,'0');
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'private',modules:['remote-room.mjs','remote-state.mjs','notices.mjs'].map(path=>({path,type:'ESModule'})),
 compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],bindings:{REMOTE_ADMIN_PIN:pin},
 durableObjects:{NOTICES:{className:'Notices',useSQLite:true},REMOTE:{className:'RemoteRoom',useSQLite:true}}}]}));
const origin='https://mindex.test';
const route=(path,options,source=origin)=>gateway.fetch(new Request(origin+path,{...options,headers:{origin:source,'Content-Type':'application/json',...options.headers}}),{
 APP_ORIGIN:origin,REALTIME:{fetch:async req=>mf.dispatchFetch(req.url,{method:req.method,headers:Object.fromEntries(req.headers),body:req.method==='POST'?await req.text():undefined})}
});
const rpc=async(name,p={})=>(await route('/rest/v1/rpc/mindex_'+(name.startsWith('monitor_')?'':'remote_')+name,{method:'POST',body:JSON.stringify(p)})).json();
const until=async fn=>{for(let i=0;i<100;i++){if(fn())return;await wait(30)}throw Error('timeout '+fn)};
const connect=async(path='/socket')=>{
 const ws=(await route(path,{headers:{Upgrade:'websocket'}})).webSocket;
 ws.accept();return ws;
};
let host,controller;
try{
 assert.equal((await route('/socket',{headers:{Upgrade:'websocket'}},'null')).status,403);
 assert.equal((await route('/rest/v1/rpc/mindex_remote_outputs',{method:'POST',body:'{}'},'https://external.test')).status,403);
 const presence=rpc;
 const token=await presence('monitor_register');
 assert.equal(await presence('monitor_ping',{p_token:token,p_status:{name:'test',output:true,extra:'private'}}),true);
 assert.deepEqual((await presence('monitor_presence'))[0].status,{name:'test',os:'',browser:'',output:true});
 const topic='mindex.department.assignees.v1',channels=remoteClient(connect);
 let ready=0,received=[];
 const sub=()=>channels.channel(topic).on('broadcast',{event:'worship-committed'},m=>received.push(m.payload)).subscribe(s=>{if(s==='SUBSCRIBED')ready++});
 const a=sub(),b=sub();
 await until(()=>ready===2);
 const payload={id:crypto.randomUUID(),project:'test',serviceId:crypto.randomUUID()};
 assert.equal(await a.send({type:'broadcast',event:'worship-committed',payload:{...payload,extra:'private'}}),'ok');
 await until(()=>received.length===1);
 assert.deepEqual(received,[payload]);a.unsubscribe();b.unsubscribe();
 if(process.argv.includes('--browser')){
  const url=await mf.ready;
  const code=await new Promise((ok,fail)=>{
   const child=spawn('python3',['remote-browser.py',url.origin],{stdio:['pipe','inherit','inherit']});
   child.on('error',fail).on('exit',ok);
   child.stdin.end(pin);
  });
  assert.equal(code,0);
 }
 const admin=await rpc('entry',{p_code:pin});
 assert.equal(admin.kind,'admin');
 const output=await rpc('output',{p_action:'register'});
 assert.ok(output.ok&&output.code!==pin);
 const tick=(info={})=>rpc('output',{p_action:'tick',p_id:output.id,p_token:output.token,p_info:{title:'test',multiAdmin:true,...info}});
 await tick();
 assert.equal((await rpc('outputs')).outputs[0].code,undefined);
 const adminConnect={p_token:admin.token,p_action:'connect',p_output:output.id,p_request:crypto.randomUUID()};
 assert.equal((await rpc('admin',adminConnect)).ready,false);
 const guest={p_token:randomBytes(32).toString('hex'),p_action:'connect',p_output:output.id,p_code:output.code};
 assert.equal((await rpc('guest',guest)).ready,false);
 const links=await tick();
 await tick({guestReady:links.guest.id,adminReady:[links.link.id]});
 assert.ok((await rpc('admin',adminConnect)).secret===links.link.secret);
 assert.ok((await rpc('guest',guest)).secret===links.guest.secret);
 assert.equal((await rpc('guest',{...guest,p_token:randomBytes(32).toString('hex')})).error,'busy');
 const invalid=await connect();
 let denied=false;invalid.addEventListener('close',()=>{denied=true;invalid.close()});
 invalid.send(JSON.stringify({topic:'mindex-remote-v3:'+randomBytes(32).toString('hex')}));
 await until(()=>denied);
 const client=remoteClient(connect),registration={secret:links.link.secret,revoke(){}};
 let count=0;
 host=await openRemote({client,registration,host:true,read:()=>({live:true,index:count}),execute:()=>{count++}});
 await until(()=>host.listening);
 controller=await openRemote({client,registration});
 await until(()=>controller.usable);
 await controller.command('next');
 await until(()=>count===1);
 await rpc('admin',{p_action:'logout',p_token:admin.token});
 await until(()=>!host.listening);
 assert.equal((await rpc('admin',adminConnect)).error,'expired');
 assert.equal(count,1);
 console.log('PASS Remote directory, guest exclusivity, encrypted app command, logout and channel revocation');
}finally{host?.close();controller?.close();await mf.dispose()}
