// Internal Windows x64 and Apple Silicon. The same GitHub Releases API trust boundary as the installer.
// No executable supplied by the renderer, Pages, temp directories or arbitrary URLs.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {compare}=require('./internal-updater');
const digest=data=>crypto.createHash('sha256').update(data).digest('hex');
const repo='min-dex/min-dex.github.io';
const hex=value=>typeof value==='string' && /^[0-9a-f]{64}$/.test(value);
async function fetchBytes(fetchImpl,url,size,id,accept,signal){
 const response=await fetchImpl(url,{redirect:'manual',headers:{Accept:accept},signal,cache:'no-store'});
 if(response.status===302 && url.startsWith('https://api.github.com/')){
   const next=new URL(response.headers.get('location'));
   if(next.origin!=='https://release-assets.githubusercontent.com'||next.username||next.password)throw Error('redirect');
   return fetchBytes(fetchImpl,next.href,size,id,accept,signal);
 }
 if(!response.ok)throw Error('download');
 const parts=[];
 let length=0;
 for await(const part of response.body){
   length+=part.length;
   if(length>size)throw Error('size');
   parts.push(part);
 }
 const bytes=Buffer.concat(parts);
 if(length!==size||digest(bytes)!==id)throw Error('digest');
 return bytes;
}
function createUiPack(root,base,vault,fetchImpl=fetch){
 if(!vault.isEncryptionAvailable()||!hex(base.ui.shell))throw Error('storage unavailable');
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 if(!fs.lstatSync(root).isDirectory())throw Error('bad root');
 const bundled=new Map(base.ui.files.map(f=>[f.name,f.id]));
 const pointer=path.join(root,'state.bin');
 const blob=id=>path.join(root,id+'.blob');
 const valid=build=>{
   if(!build||build.channel!=='internal'||build.ui?.shell!==base.ui.shell||
      !/^[a-f0-9]{40}$/.test(build.sourceCommit)||!hex(build.rendererTree)||
      !/^[\w.-]{4,80}$/.test(build.buildVersion)||compare(build.productVersion,base.productVersion)<=0)return false;
   const files=build.ui.files;
   let total=0;
   return Array.isArray(files)&&files.length===bundled.size&&files.every(({name,id,size},i)=>
     base.ui.files[i].name===name&&hex(id)&&Number.isSafeInteger(size)&&size>0&&(total+=size)<=16*1024**2);
 };
 const changes=build=>build.ui.files.filter(f=>bundled.get(f.name)!==f.id);
 const commit=next=>{
   const tmp=pointer+'.tmp';
   fs.writeFileSync(tmp,vault.encryptString(JSON.stringify(next)),{flag:'wx',flush:true});
   fs.renameSync(tmp,pointer);
   state=next;
 };
 function prune(){
   const kept=new Set([state.current,state.next].filter(Boolean).flatMap(b=>changes(b).map(f=>f.id+'.blob')));
   for(const name of fs.readdirSync(root)){
     if(/^[a-f0-9]{64}\.blob$/.test(name)&&!kept.has(name)){
       try{fs.unlinkSync(path.join(root,name));}catch{/* retry on next startup */}
     }
   }
 }
 function read(f){
   const file=blob(f.id),stat=fs.lstatSync(file);
   if(!stat.isFile()||stat.size!==f.size)throw Error('size');
   const bytes=fs.readFileSync(file);
   if(digest(bytes)!==f.id)throw Error('hash');
   return bytes.toString('utf8');
 }
 function load(build){
   if(!valid(build))return null;
   try{return {build,contents:Object.fromEntries(changes(build).map(f=>[f.name,read(f)]))};}
   catch{return null;}
 }
 // A failed trial never gets a second automatic boot. Keep the bundled app as last resort.
 let state={};
 try {
   if(fs.existsSync(pointer))state=JSON.parse(vault.decryptString(fs.readFileSync(pointer)));
 } catch { /* An unreadable receipt never authorizes code execution. */ }
 fs.rmSync(pointer+'.tmp',{force:true});
 const current=load(state.current);
 const trial=!state.trial&&load(state.next);
 const active=trial||current;
 const failed=state.next&&!trial?state.next.productVersion:state.failed;
 if(state.next||state.current&&!current)commit({current:current?.build,next:trial?.build,trial:!!trial,failed});
 prune();
 const build=active?.build||base;
 const approved=new WeakSet();
 let unavailable;
 async function lookup(release){
   if(state.next||!release||release.tag_name===unavailable||release.draft||release.prerelease||release.tag_name==='church-v'+state.failed)return null;
   const asset=release.assets.find(a=>a.name==='internal-build.json'&&a.state==='uploaded');
   if(!asset||!Number.isSafeInteger(asset.id)||asset.id<=0||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>256*1024||
      !/^sha256:[a-f0-9]{64}$/.test(asset.digest))return null;
   const bytes=await fetchBytes(fetchImpl,'https://api.github.com/repos/'+repo+'/releases/assets/'+asset.id,
     asset.size,asset.digest.slice(7),'application/octet-stream',AbortSignal.timeout(8000));
   const receipt=JSON.parse(bytes.toString('utf8')),next=receipt.build;
   if(!valid(next)||receipt.channel!=='internal'||receipt.version!==next.productVersion||
      release.tag_name!=='church-v'+next.productVersion||next.sourceCommit!==receipt.sourceCommit||
      release.target_commitish!==next.sourceCommit||compare(next.productVersion,build.productVersion)<=0)return null;
   approved.add(next);
   return next;
 }
 async function stage(next,guard,progress){
   if(!approved.has(next)||state.next||!guard())throw Error('unavailable');
   const files=changes(next),signal=AbortSignal.timeout(90000);
   let n=0;
   try{
     for(const f of files){
       if(!guard())throw Error('busy');
       if(fs.existsSync(blob(f.id)))read(f);
       else{
         const url='https://raw.githubusercontent.com/'+repo+'/'+next.sourceCommit+'/'+f.name;
         const data=await fetchBytes(fetchImpl,url,f.size,f.id,'application/octet-stream',signal);
         if(!guard())throw Error('busy');
         fs.writeFileSync(blob(f.id),data,{flag:'wx',flush:true});
       }
       progress(Math.floor(++n*100/files.length));
     }
     if(!guard()||!load(next))throw Error('unavailable');
     commit({current:current?.build,next});
   }catch(error){
     if(guard())unavailable='church-v'+next.productVersion;
     throw error;
   }finally{prune();}
 }
 function confirm(){
   if(!trial||!state.trial)return;
   commit({current:trial.build});
   prune();
 }
 return {build,contents:active?.contents,lookup,stage,confirm};
}
module.exports={createUiPack};

module.exports.supportsUiPack = (platform, arch) =>
  (platform === 'win32' && arch === 'x64') || (platform === 'darwin' && arch === 'arm64');
