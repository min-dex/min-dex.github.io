// Exercise a pinned candidate without enabling a new endpoint in production builds.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const site='https://mindex-sync.invalid',app='https://min-dex.github.io';
const client=read('mindex.edge-client.mjs'),desktop=read('electron/edge-transport.js');
const pin=s=>s.match(/^const syncOrigin='([^']*)';/m)[1];
const fixture=s=>s.replace("const syncOrigin='"+pin(s)+"';","const syncOrigin='"+site+"';");
assert.equal(pin(client),pin(desktop));
assert.equal(pin(client),pin(read('electron/preload.js')));
const contract=s=>s.match(/^const syncRpc=.*$/m)[0];
assert.equal(contract(client),contract(desktop));
assert.equal(contract(client),contract(read('tools/mindex-edge/sync-pages.mjs')));
async function run(){
 const {default:pages}=await import('../tools/mindex-edge/sync-pages.mjs');
 const module={exports:{}};
 vm.runInNewContext(fixture(desktop),{module,URL,Headers,Uint8Array,AbortSignal});
 const shell=module.exports;
 const edge=await import('data:text/javascript;base64,'+Buffer.from(fixture(client)).toString('base64'));
 const base=shell.endpoint;
 const seen=[];
 const send=async(url,init)=>{
  const r=new Request(url,init);
  assert.equal(r.redirect,'error');assert.equal(r.credentials,'omit');
  assert.equal(await r.text(),'{}');seen.push(r.url);return new Response('{}');
 };
 global.fetch=r=>send(r.url,r);
 global.window={mindexElectron:{syncOrigin:site,edgeRequest:input=>shell.request(input,send)}};
 const paths=['save_worship_service','get_worship_service','get_worship_service_if_changed','mindex_worship_snapshot_prepare','mindex_worship_prepare'].map(x=>'/rest/v1/rpc/'+x+'_v1');
 const rpc='/rest/v1/rpc/mindex_remote_output';
 for(const href of [app,'file:///index.html']){
  global.location=new URL(href);
  assert.equal(edge.edgeOrigin(),base);
  for(const p of [...paths,rpc]){
   const r=new Request(base+p,{method:'POST',body:'{}',redirect:'error',credentials:'omit'});
   await edge.transport(r);
   assert.equal(seen.pop(),(p===rpc?base:site)+p);
  }
 }
 delete window.mindexElectron.syncOrigin;
 await edge.transport(new Request(base+paths[0],{method:'POST',body:'{}'}));
 assert.equal(seen.pop(),base+paths[0]);
 const opened=[],wsSite=site.replace('https','wss');
 global.WebSocket=class {
  constructor(url){opened.push(url)}
  addEventListener(event,fn){
   if(event==='message')queueMicrotask(()=>fn({data:'{"ready":true}'}));
  }
  close(){}
 };
 for(const [url,support,target] of [[app,false,wsSite],['file:///index.html',true,wsSite],['file:///index.html',false,base.replace('https','wss')]]){
  global.location=new URL(url);
  window.mindexElectron.syncOrigin=support?site:'';
  const c=edge.remoteClient().channel('mindex.department.assignees.v1').subscribe(()=>{});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(opened.pop(),target+'/notices');
  c.unsubscribe();
 }
 const frame={url:'file:///index.html'},contents={mainFrame:frame};
 let hook;
 shell.install({ipcMain:{handle(){}},session:{webRequest:{onBeforeSendHeaders:(_,fn)=>hook=fn}},
  windows:()=>[{isDestroyed:()=>false,webContents:contents}],index:()=>frame.url});
 const check=url=>new Promise(done=>hook({frame,webContents:contents,url,requestHeaders:{Cookie:'private'}},done));
 const ws=site.replace('https','wss'),old=base.replace('https','wss');
 assert.equal((await check(old+'/notices')).requestHeaders.Origin,app);
 assert.equal((await check(ws+'/notices')).requestHeaders.Origin,app);
 assert.equal((await check(old+'/socket')).requestHeaders.Origin,app);
 assert((await check(ws+'/socket')).cancel);
 for(const url of [site+rpc,site+paths[0]+'?x=1',site+'.invalid'+paths[0]]){
  await assert.rejects(shell.request({url,method:'POST'},send),/EDGE_ROUTE_DENIED/);
 }
 const env={SYNC_ORIGIN:site,APP:{},HISTORY:{},REALTIME:{},CUTOVER:'active',ROLLBACK_CAPTURE:'1'};
 const request=(url,source=app)=>new Request(url,{method:'OPTIONS',headers:{origin:source}});
 for(const p of paths)assert.equal((await pages.fetch(request(site+p),env)).status,204);
 for(const url of [site+rpc,site+'/socket',site+paths[0]+'?x=1',base+paths[0]])
  assert.equal((await pages.fetch(request(url),env)).status,404);
 assert.equal((await pages.fetch(request(site+paths[0],'https://other.invalid'),env)).status,403);
 for(const key of ['CUTOVER','ROLLBACK_CAPTURE','REALTIME','APP','HISTORY'])
  assert.equal((await pages.fetch(request(site+paths[0]),{...env,[key]:undefined})).status,503);
 console.log('PASS pinned web and desktop sync routes, shared identity, fail-closed Pages');
}
run().catch(e=>{console.error(e);process.exitCode=1});
