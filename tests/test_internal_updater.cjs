const {test}=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const {createInstallerDownloader,verifyInstaller,discardInstaller}=require('../electron/internal-installer');
const payload=Buffer.from('installer fixture');
const digest='sha256:'+createHash('sha256').update(payload).digest('hex');
const {chooseRelease,createInternalUpdateController}=require('../electron/internal-updater');
const release=(version='1.0.1',target='mac-arm64.dmg')=>({tag_name:'church-v'+version,assets:[{name:`Mindex-${version}-${target}`,browser_download_url:`https://github.com/min-dex/min-dex.github.io/releases/download/church-v${version}/Mindex-${version}-${target}`,id:123,state:'uploaded',size:payload.length,digest}]});
test('internal release selection uses semantic versions and exact architecture/repository',()=>{
 assert.equal(chooseRelease([release('1.0.2'),release('1.0.10')],'1.0.0','darwin','arm64').version,'1.0.10');
 assert.equal(chooseRelease([release('1.0.0')],'1.0.0','darwin','arm64'),null);
 assert.equal(chooseRelease([{...release(),draft:true},{...release(),prerelease:true}],'1.0.0','darwin','arm64'),null);
 for(const target of ['https://evil.invalid/a','file:///tmp/a']){const bad=release();bad.assets[0].browser_download_url=target;assert.throws(()=>chooseRelease([bad],'1.0.0','darwin','arm64'),/Incomplete/);}
 assert.throws(()=>chooseRelease([release()],'1.0.0','darwin','x64'),/Incomplete/);
 assert.equal(chooseRelease([release()],'1.0.0','darwin','arm64').url,'https://api.github.com/repos/min-dex/min-dex.github.io/releases/assets/123?download=1');
 for(const digest of [null,'md5:bad','sha256:bad']){
  const bad=release();bad.assets[0].digest=digest;
  assert.throws(()=>chooseRelease([bad],'1.0.0','darwin','arm64'),/Incomplete/);
 }
 assert.equal(chooseRelease([release('1.0.1','win-x64.exe')],'1.0.0','win32','x64').version,'1.0.1');
});
function nativeDownloadFixture({bytes=payload,redirect='https://release-assets.githubusercontent.com/asset',interrupted=false}={}){
 const session=new EventEmitter();
 let filter,starts=0;
 session.webRequest={onBeforeRequest(cb){filter=cb;}};
 session.downloadURL=(url,{headers})=>{
  assert.equal(headers.Accept,'application/octet-stream');
  assert.equal(url,'https://api.github.com/repos/min-dex/min-dex.github.io/releases/assets/123?download=1');
  starts++;
  for(const step of [url,redirect])filter({url:step},result=>{
   if(result.cancel)throw Error('Unexpected download URL');
  });
  const item=new EventEmitter();
  item.getURLChain=()=>[url,redirect];
  item.getTotalBytes=()=>payload.length;
  item.getReceivedBytes=()=>bytes.length;
  item.setSavePath=file=>{
   fs.writeFileSync(file,bytes);
   setImmediate(()=>{
    item.emit('updated',null,'progressing');
    item.emit('done',null,interrupted?'interrupted':'completed');
   });
  };
  session.emit('will-download',{preventDefault(){throw Error('Unexpected download');}},item);
 };
 return {session,starts:()=>starts};
}

for(const [platform,arch,target] of [
 ['darwin','arm64','mac-arm64.dmg'],['darwin','x64','mac-x64.dmg'],['win32','x64','win-x64.exe'],
]){
 test(platform+' '+arch+' stages one verified installer and requires a separate open',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'mindex-update-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const native=nativeDownloadFixture();
  let reads=0,opens=0,live=false,fail=false,openFailure=true,openedFile;
  const states=[];
  const c=createInternalUpdateController({version:'1.0.0',platform,arch,enabled:()=>true,
   presenterOpen:()=>live,notify:state=>states.push(state),fetchImpl:async()=>{
    reads++;if(fail)throw Error('offline secret');
    return {ok:true,text:async()=>JSON.stringify([release('1.0.1',target)])};
   },downloadInstaller:createInstallerDownloader(native.session,root),verifyInstaller,discardInstaller,markInstaller:async()=>{},
   openInstaller:async file=>{opens++;openedFile=file;return openFailure?'blocked':'';}});
  fail=true;assert.equal((await c.check()).ok,false);assert(!JSON.stringify(states).includes('secret'));
  fail=false;await Promise.all([c.check(),c.check()]);assert.equal(reads,2);
  live=true;assert.equal((await c.download()).reason,'presenter-active');
  live=false;await Promise.all([c.download(),c.download()]);
  assert.equal(native.starts(),1);assert.equal(c.snapshot().status,'downloaded');assert.equal(opens,0);
  assert(states.some(state=>state.status==='downloading'));
  await c.check();assert.equal(reads,2);
  live=true;assert.equal((await c.install()).reason,'presenter-active');assert.equal(opens,0);
  live=false;assert.equal((await c.install()).reason,'installer-open-failed');
  openFailure=false;assert.deepEqual(await c.install(),{ok:true,installerOpened:true});
  assert.equal(path.basename(openedFile),'Mindex-1.0.1-'+target);
  fs.writeFileSync(openedFile,Buffer.alloc(payload.length));
  assert.equal((await c.install()).ok,false);assert.equal(opens,2);
  assert.deepEqual(fs.readdirSync(root),[]);
 });
}
test('failed, corrupt and untrusted downloads leave no staged installer',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mindex-update-test-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const fixture of [{interrupted:true},{bytes:Buffer.alloc(payload.length)},{redirect:'http://release-assets.githubusercontent.com/asset'},{redirect:'https://evil.invalid/asset'}]){
  const native=nativeDownloadFixture(fixture);
  const c=createInternalUpdateController({version:'1.0.0',platform:'darwin',arch:'arm64',enabled:()=>true,
   presenterOpen:()=>false,notify:()=>{},fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify([release()])}),
   downloadInstaller:createInstallerDownloader(native.session,root),verifyInstaller,discardInstaller,markInstaller:async()=>{},
   openInstaller:async()=>assert.fail('Unverified installer cannot be opened')});
  await c.check();assert.equal((await c.download()).ok,false);
  assert.equal((await c.install()).reason,'update-not-ready');
  assert.deepEqual(fs.readdirSync(root),[]);
 }
});
test('internal build keeps real identity while signed defaults stay protected',()=>{
 const pkg=require('../package.json'),config=require('../electron-builder.internal.cjs');
 assert.equal(config.appId,pkg.build.appId);assert.equal(config.productName,'Mindex');assert.equal(config.extraMetadata.mindexInternalBuild,true);
 assert.equal(config.mac.identity,'-');assert.equal(config.mac.hardenedRuntime,false);assert.equal(pkg.build.mac.hardenedRuntime,true);
 assert.equal(config.publish,null);assert.equal(config.win.signExecutable,false);assert.notEqual(config.win.signAndEditExecutable,false);assert.equal(config.mac.notarize,false);assert.equal(pkg.build.mac.notarize,true);
});

test('internal acceptance cannot send a real broadcast and retains final platform gates',()=>{
 const fs=require('node:fs');
 const source=fs.readFileSync('electron/youtube-window.js','utf8');
 assert.match(source,/mindexTestBuild === true \|\| globalThis.__mindexTestIsolation/);
 const workflow=fs.readFileSync('.github/workflows/desktop-release.yml','utf8');
 for(const value of ['electron-builder.internal.cjs','internal-proof.json','verify_published_upgrade.py','desktop_candidate.py record','mac-arm64','win-x64','tests/test_desktop_youtube_local.cjs','codesign --verify --deep --strict'])assert(workflow.includes(value));
 assert(!workflow.includes('continue-on-error:'));
});

test('a presenter opened during download blocks installer launch and retains the verified file',async()=>{
 let live=false,openCount=0,finishDownload,started;
 const began=new Promise(resolve=>{started=resolve;});
 const c=createInternalUpdateController({version:'1.0.0',platform:'darwin',arch:'arm64',enabled:()=>true,presenterOpen:()=>live,notify:()=>{},
  fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify([release()])}),
  downloadInstaller:async()=>{started();return new Promise(resolve=>{finishDownload=resolve;});},
  verifyInstaller:async()=>{},markInstaller:async()=>{},discardInstaller:async()=>{},openInstaller:async()=>{openCount++;return '';}});
 await c.check();
 const downloading=c.download();await began;live=true;
 finishDownload('/verified-fixture');assert.equal((await downloading).ok,true);
 assert.equal(c.snapshot().presenterOpen,true);
 assert.equal((await c.install()).reason,'presenter-active');assert.equal(openCount,0);
 live=false;assert.equal((await c.install()).installerOpened,true);assert.equal(openCount,1);
});

test('download rechecks output and lookup changes at dispatch time',async()=>{
 let live=false,opens=0;
 const c=createInternalUpdateController({version:'1.0.0',platform:'darwin',arch:'arm64',enabled:()=>true,presenterOpen:()=>live,notify:()=>{},fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify([release()])}),downloadInstaller:async()=>{opens++;return '/fixture';},verifyInstaller:async()=>{},discardInstaller:async()=>{}});
 await c.check();const first=c.download();live=true;
 assert.equal((await first).reason,'presenter-active');assert.equal(opens,0);
 live=false;const second=c.download();const lookup=c.check();
 assert.equal((await second).reason,'update-not-ready');await lookup;assert.equal(opens,0);
 await Promise.all([c.download(),c.download()]);assert.equal(opens,1);
});

test('web parity compares renderer identity and never hides installer updates when offline',async()=>{
 for(const mode of ['matched','different','offline']){
  const hash='a'.repeat(64);
  const c=createInternalUpdateController({version:'1.0.1',platform:'darwin',arch:'arm64',rendererTree:hash,enabled:()=>true,presenterOpen:()=>false,notify:()=>{},fetchImpl:async url=>{
   if(url.includes('api.github.com'))return {ok:true,text:async()=>JSON.stringify([release('1.0.2')])};
   assert.equal(url,'https://min-dex.github.io/mindex-build.json');
   if(mode==='offline')throw Error('offline');
   return {ok:true,text:async()=>JSON.stringify({rendererTree:mode==='matched'?hash:'b'.repeat(64)})};
  }});
  assert((await c.check()).ok);assert.equal(c.snapshot().status,'available');
  assert.equal(c.snapshot().webSync,mode==='offline'?'unknown':mode);
 }
});


test('encoder digest handles multi-chunk files and reports changed bytes compactly',()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
 const {fileIdentity}=require('../scripts/packaged-encoder-identity.cjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mindex-digest-'));
 try {
  const file=path.join(dir,'fixture'),data=Buffer.alloc(3*1024*1024+17,7);fs.writeFileSync(file,data);
  const before=fileIdentity(file);assert.deepEqual(before,{bytes:data.length,sha256:crypto.createHash('sha256').update(data).digest('hex')});
  data[data.length-1]=8;fs.writeFileSync(file,data);assert.notEqual(fileIdentity(file).sha256,before.sha256);
 } finally {fs.rmSync(dir,{recursive:true});}
});
test('clean installed downloads only after upgrade, preserving unrelated and newer files',async t=>{
 const {pruneInstallers}=require('../electron/internal-installer');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'updater-prune-'));
 t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
 function seed(version,target='win-x64.exe',data=payload){
   const dir=fs.mkdtempSync(path.join(root,'mindex-update-'));
   const name=release(version,target).assets[0].name;
   fs.writeFileSync(path.join(dir,'receipt.json'),JSON.stringify({name,size:payload.length,sha256:digest.slice(7)}));
   fs.writeFileSync(path.join(dir,name),data);
   return path.join(dir,name);
 }
 const old=seed('1.2.18'), now=seed('1.3.0'), keep=path.join(path.dirname(old),'notes.txt');
 fs.writeFileSync(keep,'keep');
 const other=[keep,seed('1.3.1'),seed('1.2.18','mac-arm64.dmg'),seed('1.2.18','win-x64.exe',Buffer.alloc(payload.length))];
 assert.equal(await pruneInstallers(root,'1.2.17','win32','x64'),0);
 assert.equal(await pruneInstallers(root,'1.3.0','win32','x64',()=>false),0);
 assert.equal(await pruneInstallers(root,'1.3.0','win32','x64'),payload.length*2);
 assert.ok(!fs.existsSync(old)&&!fs.existsSync(now)&&other.every(f=>fs.existsSync(f)));
 assert.equal(await pruneInstallers(root,'1.3.0','win32','x64'),0);
});

test('only a smaller patch for the installed shell and exact release is eligible',()=>{
 for(const [platform,arch,target] of [
  ['darwin','arm64','mac-arm64.dmg'],['darwin','x64','mac-x64.dmg'],['win32','x64','win-x64.exe']
 ]){
  const row=release('1.3.2',target);
  const base=row.assets[0];
  base.size=1000;
  const suffix='.from-1.3.0.delta';
  const patch={...base,id:456,size:800,name:base.name+suffix,browser_download_url:base.browser_download_url+suffix};
  const pick=override=>chooseRelease([{...row,assets:[base,{...patch,...override}]}],'1.3.1',platform,arch,'1.3.0');
  assert.equal(pick({}).delta.name,patch.name);
  for(const bad of [{id:123},{size:801},{name:base.name+'.from-1.3.1.delta'},{digest:''},{browser_download_url:'https://example.org'},{state:'new'}]){
   assert.equal(pick(bad).delta,undefined);
  }
 }
});

test('worker restores exact installer or falls back once and never opens on download',async t=>{
 const {withDelta}=require('../electron/installer-delta');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mindex-worker-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const original=Buffer.alloc(1024*1024,55);
 const sum=b=>createHash('sha256').update(b).digest('hex');
 const base=path.join(root,'app.asar');
 const bytes=Buffer.concat([original,Buffer.from('end')]);
 const span=Buffer.alloc(12);
 span.writeUInt32BE(original.length,8);
 const patch=require('node:zlib').gzipSync(Buffer.concat([Buffer.from('MINDEX-D2R'),
   Buffer.from(sum('app.asar'),'hex'),span,Buffer.from(sum(original),'hex'),
   Buffer.from('L\0\0\0\x03endE')]));
 const asset={name:'fixture.exe',size:bytes.length,sha256:sum(bytes),
   delta:{name:'fixture.delta',size:patch.length,sha256:sum(patch)}};
 for(const mode of ['valid','damaged','bad digest','low disk','full disk','wrong target','live']){
  fs.writeFileSync(base,mode==='damaged'?Buffer.from('changed'):original);
  const calls=[];
  let live=false;
  const download=withDelta(async a=>{
   calls.push(a.name);
   const file=path.join(fs.mkdtempSync(path.join(root,'transfer-')),a.name);
   fs.writeFileSync(file,a.name===asset.name?bytes:mode==='bad digest'?Buffer.alloc(patch.length):patch);
   if(mode==='live')live=true;
   return file;
  },root,root,()=>!live,async()=>({bsize:1,bavail:mode==='full disk'?0:mode==='low disk'?256*1024**2+asset.size:500*1024**2}));
  const selected=mode==='wrong target'?{...asset,sha256:'0'.repeat(64)}:asset;
  if(mode==='full disk'){
   await assert.rejects(download(selected,()=>{}),{code:'ENOSPC'});
   assert.deepEqual(calls,[]);
  }else if(mode==='live'){
   await assert.rejects(download(selected,()=>{}),/Busy/);
   assert.deepEqual(calls,['fixture.delta']);
  }else{
   const file=await download(selected,()=>{});
   assert.deepEqual(calls,mode==='valid'?['fixture.delta']:mode==='low disk'?['fixture.exe']:['fixture.delta','fixture.exe']);
   await verifyInstaller(file,asset);
   await discardInstaller(file);
  }
  assert.deepEqual(fs.readdirSync(root),['app.asar']);
 }
});

test('restart reuses a verified download, checks again at open, preserves prior directory',async t=>{
 const {reusableInstaller,pruneInstallers}=require('../electron/internal-installer');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mindex-restart-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const row=release();
 const expected=chooseRelease([row],'1.0.0','darwin','arm64');
 const {name,sha256,size}=expected;
 const dir=fs.mkdtempSync(path.join(root,'mindex-update-'));
 const file=path.join(dir,name);
 const receipt=path.join(dir,'receipt.json');
 fs.writeFileSync(receipt,JSON.stringify({name,sha256,size}));
 fs.writeFileSync(file,payload);
 fs.writeFileSync(path.join(dir,'keep'),'unrelated');
 let transfers=0,opened=0;
 const create=()=>createInternalUpdateController({version:'1.0.0',platform:'darwin',arch:'arm64',
   enabled:()=>true,presenterOpen:()=>false,notify:()=>{},fetchImpl:async()=>({ok:true,text:async()=>JSON.stringify([row])}),
   reuseInstaller:a=>reusableInstaller(root,a,()=>true),verifyInstaller,discardInstaller,
   downloadInstaller:async()=>{transfers++;throw Error('network unavailable');},
   markInstaller:async()=>{},openInstaller:async f=>{assert.equal(f,file);opened++;return '';}});
 const first=create();
 await first.check();
 assert.equal((await first.download()).ok,true);
 assert.equal(transfers,0);
 assert.equal(opened,0);
 assert.equal((await first.install()).installerOpened,true);
 const next=create();
 await next.check();
 assert.equal((await next.download()).ok,true);
 fs.writeFileSync(file,Buffer.alloc(size));
 assert.equal((await next.install()).ok,false);
 assert.equal(opened,1);
 assert.equal(transfers,0);
 assert.ok(fs.existsSync(path.join(dir,'keep')));
 await next.check();
 assert.equal((await next.download()).ok,false);
 assert.equal(transfers,1);
 fs.writeFileSync(file,payload);
 assert.equal(await reusableInstaller(root,expected,()=>false),null);
 for(const changed of [{name:'other.dmg'},{sha256:'0'.repeat(64)},{size:size+1}]){
   fs.writeFileSync(receipt,JSON.stringify({name,sha256,size,...changed}));
   assert.equal(await reusableInstaller(root,expected,()=>true),null);
 }
 const patch=name+'.from-1.0.0.delta';
 fs.writeFileSync(receipt,JSON.stringify({name:patch,sha256,size}));
 fs.writeFileSync(path.join(dir,patch),payload);
 assert.equal(await pruneInstallers(root,'1.0.0','darwin','arm64'),0);
 assert.equal(await pruneInstallers(root,'1.0.1','darwin','arm64'),size);
 assert.deepEqual(fs.readdirSync(dir).sort(),[name,'keep'].sort());
});

test('parallel parity and UI checks, live interruption keeps the verified UI choice',async()=>{
 let live=false,started=false,looking=false,finish,stages=0;
 const wait=new Promise(resolve=>{finish=resolve});
 const c=createInternalUpdateController({version:'1.0.0',platform:'darwin',arch:'arm64',rendererTree:'a'.repeat(64),
  enabled:()=>true,presenterOpen:()=>live,notify:()=>{},downloadInstaller:()=>assert.fail(),
  fetchImpl:async url=>{
   if(url.includes('api.github.com'))return Response.json([release()]);
   started=true;await wait;return Response.json({rendererTree:'a'.repeat(64)});
  },uiPack:{lookup:async()=>{looking=true;await wait;return {}},stage:async()=>{if(++stages===1){live=true;throw Error('busy')}}}});
 const task=c.check();await new Promise(setImmediate);assert.ok(started && looking);finish();
 assert.equal((await task).state.partial,true);
 assert.equal((await c.download()).reason,'presenter-active');
 assert.equal(c.snapshot().partial,true);live=false;
 assert.equal((await c.download()).staged,true);
});
