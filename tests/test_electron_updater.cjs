const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {createUpdateController}=require('../electron/updater');
function fixture(){
 const updater=new EventEmitter();let live=false,enabled=true,installs=0,checks=0,downloads=0;
 updater.checkForUpdates=async()=>{checks++;updater.emit('update-available',{version:'1.2.3'});};
 updater.downloadUpdate=async()=>{downloads++;updater.emit('update-downloaded',{version:'1.2.3'});};
 updater.quitAndInstall=()=>{installs++;};
 const controller=createUpdateController({updater,enabled:()=>enabled,presenterOpen:()=>live,notify:()=>{}});
 return {updater,controller,live:v=>live=v,enable:v=>enabled=v,counts:()=>({checks,downloads,installs})};
}
test('explicit download/install, duplicate checks and downloads coalesce',async()=>{
 const f=fixture(),c=f.controller;
 assert.equal(f.updater.autoDownload,false);assert.equal(f.updater.autoInstallOnAppQuit,false);
 assert.equal(c.install().reason,'update-not-ready');
 await Promise.all([c.check(),c.check()]);
 assert.equal(c.snapshot().status,'available');assert.equal(f.counts().downloads,0);
 await Promise.all([c.download(),c.download()]);assert.equal(c.snapshot().status,'downloaded');
 await c.check();assert.equal(c.snapshot().status,'downloaded');
 f.live(true);assert.equal(c.install().reason,'presenter-active');assert.equal(f.counts().installs,0);
 f.live(false);assert.equal(c.install().ok,true);assert.equal(c.install().ok,false);
 assert.deepEqual(f.counts(),{checks:1,downloads:1,installs:1});
});
test('failed network/download can retry; errors never expose credentials',async()=>{
 const f=fixture(),c=f.controller;
 f.updater.checkForUpdates=async()=>{throw Error('secret-url?token=private');};
 assert.equal((await c.check()).ok,false);assert.equal(c.snapshot().status,'error');
 assert.doesNotMatch(JSON.stringify(c.snapshot()),/secret|private/);
 f.updater.checkForUpdates=async()=>f.updater.emit('update-available',{version:'2.0.0'});
 await c.check();f.updater.downloadUpdate=async()=>{throw Error('offline');};
 assert.equal((await c.download()).ok,false);
 await c.check();f.updater.downloadUpdate=async()=>f.updater.emit('update-downloaded',{version:'2.0.0'});
 await c.download();assert.equal(c.snapshot().status,'downloaded');
 f.enable(false);assert.equal(c.install().reason,'updates-unavailable');assert.equal((await c.check()).ok,false);
});
test('late install attempt rechecks live output, and current-version state clears stale availability',async()=>{
 const f=fixture(),c=f.controller;await c.check();
 f.updater.checkForUpdates=async()=>f.updater.emit('update-not-available',{});
 await c.check();assert.equal((await c.download()).reason,'update-not-available');
 assert.equal(c.snapshot().status,'current');
});
test('main-process IPC accepts controller only and blocks install while presenter exists',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const handlers={},windows=[];let installed=0,testBuild=false,mediaPackBuild=false,broadcastActive=false,applicationMenu;
 class Window extends EventEmitter {
  constructor(options){super();this.options=options;this.shown=0;this.fullscreen=false;this.webContents=new EventEmitter();this.webContents.send=()=>{};this.webContents.mainFrame={};windows.push(this);}
  isDestroyed(){return false;} isVisible(){return true;} isMinimized(){return false;}
  isFullScreen(){return this.fullscreen;} hide(){this.hidden=true;} showInactive(){this.hidden=false;} destroy(){this.emit("closed");}
  show(){this.shown++;} setFullScreen(value){this.fullscreen=value;} focus(){} close(){} loadFile(){} loadURL(){} setAlwaysOnTop(){} setBounds(bounds){this.bounds=bounds;}
 }
 const app=new EventEmitter();app.isPackaged=true;app.getAppPath=()=>path.resolve('Program Files','Mindex','resources','app.asar');app.getPath=()=>'/fixture/profile';app.whenReady=()=>Promise.resolve();
 const updater=new EventEmitter();updater.checkForUpdates=async()=>updater.emit('update-available',{version:'1.0.0'});
 updater.downloadUpdate=async()=>updater.emit('update-downloaded',{version:'1.0.0'});updater.quitAndInstall=()=>installed++;
 const display={id:1,bounds:{x:0,y:0,width:1920,height:1080}};
 const electron={app,session:{defaultSession:{webRequest:{onBeforeRequest(){},onBeforeSendHeaders(filter,hook){this.filter=filter;this.hook=hook}}}},BrowserWindow:Window,ipcMain:{handle:(k,h)=>handlers[k]=h,on:(k,h)=>handlers[k]=h},
  screen:Object.assign(new EventEmitter(),{getAllDisplays:()=>[display],getPrimaryDisplay:()=>display}),Menu:{getApplicationMenu:()=>null,buildFromTemplate:items=>({items}),setApplicationMenu:menu=>{applicationMenu=menu;}}};
 const broadcast = Object.assign(()=>{}, {isActive:()=>broadcastActive});
 const loadFromMain=require('node:module').createRequire(path.resolve(__dirname,'../electron/main.js'));
 const context={require:name=>name==='./keynote-bridge'?require('../electron/keynote-bridge'):name==='./output-close-guard'?require('../electron/output-close-guard'):name==='./youtube-window'?broadcast:name==='./test-isolation'?require('../electron/test-isolation'):name==='../mindex-build.json'?{channel:'release'}:name==='../package.json'?{mindexTestBuild:testBuild,mindexLocalMediaPackBuild:mediaPackBuild}:name==='electron'?electron:name==='electron-updater'?{autoUpdater:updater}:name==='./updater'?{createUpdateController}:name==='./keynote-importer'?{}:loadFromMain(name),
  process:{platform:'darwin',env:{},resourcesPath:'/fixture/resources'},__dirname:path.resolve(__dirname,'../electron'),console,setTimeout:()=>0,setInterval:()=>0,clearInterval(){},clearTimeout(){}};
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../electron/main.js'),'utf8'),context);
 await new Promise(r=>setImmediate(r));
 assert.deepEqual(Array.from(applicationMenu.items,item=>item.role),['appMenu','fileMenu','editMenu','viewMenu','windowMenu']);
 const event={sender:windows[0].webContents,senderFrame:windows[0].webContents.mainFrame};
 const wr=electron.session.defaultSession.webRequest;
 const ws='wss://mindex-gateway.mindex-b69.workers.dev';
 const syncWs=require('../electron/edge-transport').syncSocket;
 assert.deepEqual(wr.filter.urls,syncWs?[ws+'/*',syncWs+'/*']:[ws+'/*']);
 const before=(frame,url)=>new Promise(done=>wr.hook({webContents:event.sender,frame,url,
  requestHeaders:{Origin:'null',Cookie:'test',Authorization:'test'}},done));
 const fixtureURL=file=>require('node:url').pathToFileURL(path.join(app.getAppPath(),file)).href;
 event.senderFrame.url=fixtureURL('other.html');
 assert.deepEqual(await before(event.senderFrame,ws+'/socket'),{cancel:true});
 event.senderFrame.url=fixtureURL('index.html');
 assert.deepEqual(await before({},ws+'/socket'),{cancel:true});
 assert.deepEqual(await before(event.senderFrame,ws+'/other'),{cancel:true});
 for(const path of ['/socket','/notices'])assert.deepEqual(await before(event.senderFrame,ws+path),
  {requestHeaders:{Origin:'https://min-dex.github.io'}});
 event.senderFrame.url=fixtureURL('index.html')+'?outputSession=test#presenter';
 assert.deepEqual(await before(event.senderFrame,ws+'/notices'),{requestHeaders:{Origin:'https://min-dex.github.io'}});
 assert.throws(()=>handlers['mindex:edge-request']({sender:{},senderFrame:{}},{}),/EDGE_FRAME_DENIED/);
 for(const name of ["open-presenter","close-presenter","fullscreen-presenter","set-presenter-always-on-top","import-keynote-deck","check-for-updates"]){
  for(const foreign of [{sender:{}},{sender:event.sender,senderFrame:{}}])assert.equal((await handlers["mindex:"+name](foreign,{})).reason,"untrusted-window");
 }
 assert.equal(handlers['mindex:ui-content']({sender:{}}),null);
 assert.equal(handlers['mindex:ui-ready']({sender:{}}),undefined);
 assert.equal(handlers['mindex:install-update']({sender:{}}).reason,'untrusted-window');
 await handlers['mindex:check-for-updates'](event);await handlers['mindex:download-update'](event);
 const notices=[];windows[0].webContents.send=(...args)=>notices.push(args);
 handlers['mindex:open-presenter'](event,{url:'file:///app?outputSession=test'});
 const output=windows[1];assert.equal(output.options.backgroundColor,'#000000');assert.equal(output.shown,0);
 output.emit('ready-to-show');assert.equal(output.shown,0,'native document readiness must not expose an unpainted frame');
 assert.equal(handlers['mindex:presenter-frame-ready'](event).ok,false);
 assert.equal(handlers['mindex:presenter-frame-ready']({sender:output.webContents,senderFrame:{}}).ok,false);
 let restarts=0;
 windows[0].webContents.reload=()=>restarts++;
 const crash=reason=>windows[0].webContents.emit('render-process-gone',{}, {reason});
 crash('clean-exit');assert.equal(restarts,0);
 crash('crashed');crash('crashed');assert.equal(restarts,1);
 assert.equal(windows[1],output);assert.equal(windows.length,2);
 const outputEvent={sender:output.webContents,senderFrame:output.webContents.mainFrame};
 assert.equal(handlers['mindex:presenter-frame-ready'](outputEvent).ok,true);assert.equal(output.shown,1);assert.equal(output.fullscreen,true);
 handlers['mindex:presenter-frame-ready'](outputEvent);assert.equal(output.shown,1);

 assert.equal(handlers['mindex:install-update'](event).reason,'presenter-active');assert.equal(installed,0);
 electron.screen.emit('display-removed',{},display);assert.ok(output.hidden && !output.fullscreen);
 electron.screen.emit('display-added',{},{id:2});assert.ok(output.hidden);
 const bounds={...display.bounds,x:2000};
 electron.screen.emit('display-added',{},{...display,bounds});
 assert.ok(!output.hidden && output.fullscreen);assert.deepEqual(output.bounds,bounds);assert.equal(windows.length,2);
 output.emit('leave-full-screen');
 output.setFullScreen=()=>{};
 electron.screen.emit('display-removed',{},display);electron.screen.emit('display-added',{},display);
 assert.ok(output.hidden);output.emit('leave-full-screen');assert.ok(!output.hidden);
 assert.ok(notices.some(([name])=>name==='mindex:displays-changed'));
 handlers['mindex:close-presenter'](event);
 assert.equal(handlers['mindex:install-update'](event).reason,'presenter-active');
 output.webContents.emit('render-process-gone');
 assert.ok(notices.some(([name,id])=>name==='mindex:presenter-lost' && id==='test'));
 assert.equal(electron.screen.listenerCount('display-added'),1);broadcastActive=true;
 assert.equal(handlers['mindex:install-update'](event).reason,'presenter-active');assert.equal(installed,0);
 broadcastActive=false;assert.equal(handlers['mindex:install-update'](event).ok,true);assert.equal(installed,1);
 testBuild=true;assert.equal((await handlers['mindex:check-for-updates'](event)).reason,'updates-unavailable');
 testBuild=false;mediaPackBuild=true;assert.equal((await handlers['mindex:check-for-updates'](event)).reason,'updates-unavailable');
});

test('startup update work waits for both output and broadcast and respects later disable',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const source=fs.readFileSync('electron/main.js','utf8');
 let busy=true,enabled=true,work=0,scheduled;
 const ctx=vm.createContext({presenterWindow:{isDestroyed:()=>false},require:()=>({isActive:()=>busy}),
  updatesEnabled:()=>enabled,setTimeout:(f,ms)=>{assert.equal(ms,15000);scheduled=f;return 1}});
 vm.runInContext(source.slice(source.indexOf('function updateIdle('),source.indexOf('let uiPack,')),ctx);
 ctx.whenUpdateIdle(()=>work++);assert.equal(work,0);
 ctx.presenterWindow=null;scheduled();assert.equal(work,0);
 busy=false;scheduled();assert.equal(work,1);
 busy=true;ctx.whenUpdateIdle(()=>work++);enabled=false;busy=false;scheduled();assert.equal(work,1);
});
