const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createUiPack}=require('../electron/ui-pack');
const {createInternalUpdateController}=require('../electron/internal-updater');
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t, target='win-x64.exe'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mindex-ui-test-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const vault={encryptString:s=>Buffer.from(s),decryptString:b=>b.toString(),isEncryptionAvailable:()=>true};
 const data=new Map(),requests=[];
 const entry=(name,text)=>({name,id:digest(text),size:Buffer.byteLength(text)});
 const base={productVersion:'1.3.0',channel:'internal',rendererTree:digest('tree'),ui:{shell:digest('shell'),files:[entry('styles.css','a'),entry('app.runtime.js','b')]}};
 const make=(v,css,js,mutate=()=>{})=>{
   const version='1.3.'+v,sha=digest(version).slice(0,40);
   const build={...base,productVersion:version,sourceCommit:sha,buildVersion:'test-'+v,ui:{shell:base.ui.shell,files:[entry('styles.css',css),entry('app.runtime.js',js)]}};
   mutate(build);
   const bytes=JSON.stringify({version,sourceCommit:sha,channel:'internal',build});
   data.set('https://api.github.com/repos/min-dex/min-dex.github.io/releases/assets/'+v,bytes);
   const raw='https://raw.githubusercontent.com/min-dex/min-dex.github.io/'+sha+'/';
   data.set(raw+'styles.css',css);data.set(raw+'app.runtime.js',js);
   const name='Mindex-'+version+'-'+target;
   return {tag_name:'church-v'+version,target_commitish:sha,assets:[
     {name:'internal-build.json',id:v,size:bytes.length,digest:'sha256:'+digest(bytes),state:'uploaded'},
     {name,id:99,size:100,state:'uploaded',digest:'sha256:'+digest('installer'),browser_download_url:'https://github.com/min-dex/min-dex.github.io/releases/download/church-v'+version+'/'+name}]};
 };
 const open=()=>createUiPack(dir,base,vault,async url=>{
   assert.ok(data.has(url));requests.push(url);return new Response(data.get(url));
 });
 return {dir,make,open,data,requests,count:()=>fs.readdirSync(dir).filter(n=>n.endsWith('.blob')).length};
}
const stage=async(p,r)=>p.stage(await p.lookup(r),()=>true,()=>{});
test('unsupported shells retain the manual installer',()=>{
 const {supportsUiPack}=require('../electron/ui-pack');
 assert.equal(supportsUiPack('darwin','x64'),false);
 assert.equal(supportsUiPack('linux','arm64'),false);
});
for (const [platform,arch,target] of [['win32','x64','win-x64.exe'],['darwin','arm64','mac-arm64.dmg']])
test(platform+' update stages only changed bytes, preserves live UI, rolls back and prunes',async t=>{
 assert.equal(require('../electron/ui-pack').supportsUiPack(platform,arch),true);
 const {open,make,count,requests,dir}=fixture(t,target);
 const p=open(),release=make(1,'new','b');
 const controller=createInternalUpdateController({version:'1.3.0',platform,arch,uiPack:p,enabled:()=>true,presenterOpen:()=>false,notify:()=>{},fetchImpl:async()=>Response.json([release]),downloadInstaller:()=>assert.fail()});
 assert.equal((await controller.check()).state.partial,true);
 assert.ok((await controller.download()).staged);
 assert.equal((await controller.check()).state.status,'staged');
 assert.equal(p.contents,undefined);
 assert.equal(requests.length,2);assert.ok(requests[1].endsWith('/styles.css'));
 const next=open();assert.equal(next.contents['styles.css'],'new');next.confirm();
 await stage(open(),make(2,'new','js2'));assert.equal(count(),2);assert.equal(requests.length,4);
 assert.equal(open().contents['app.runtime.js'],'js2');
 const rollback=open();assert.equal(rollback.build.productVersion,'1.3.1');assert.equal(count(),1);
 assert.equal(await rollback.lookup(make(2,'new','js2')),null);
 const notes=path.join(dir,'notes.txt');fs.writeFileSync(notes,'keep');
 await stage(rollback,make(3,'a','js3'));assert.equal(count(),2);
 const trial=open();trial.confirm();assert.equal(count(),1);assert.ok(fs.existsSync(notes));
 assert.equal(open().contents['app.runtime.js'],'js3');
 fs.writeFileSync(path.join(dir,digest('js3')+'.blob'),'bad');
 assert.equal(open().build.productVersion,'1.3.0');assert.equal(count(),0);
});
test('reject foreign shell, source, path, invalid receipt, corrupt payload and mid-download broadcast',async t=>{
 const {open,make,data,count}=fixture(t),p=open();
 assert.equal(await p.lookup(make(1,'c','d',b=>b.ui.shell=digest('new native'))),null);
 assert.equal(await p.lookup(make(2,'c','d',b=>b.ui.files[0].name='../electron/main.js')),null);
 const wrong=make(3,'c','d');wrong.target_commitish='a'.repeat(40);
 assert.equal(await p.lookup(wrong),null);
 const r=make(4,'c','d');r.assets[0].digest='sha256:'+digest('other');
 await assert.rejects(p.lookup(r),/digest/);
 const broken=make(5,'c','d');
 data.set([...data.keys()].at(-1),'x');
 await assert.rejects(stage(p,broken),/digest/);assert.equal(count(),0);
 let idle=true;
 await assert.rejects(p.stage(await p.lookup(make(6,'c','d')),()=>idle,()=>{idle=false}),/busy/);
 assert.equal(count(),0);assert.equal(open().contents,undefined);
});
