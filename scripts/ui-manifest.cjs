// Derive the compatible renderer subset exclusively from committed files.
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const digest=b=>createHash('sha256').update(b).digest('hex');
function uiManifest(root){
 const git=(...args)=>execFileSync('git',args,{cwd:root,maxBuffer:16*1024**2});
 const read=name=>git('show','HEAD:'+name);
 const html=read('index.html').toString();
 const pkg=JSON.parse(read('package.json'));
 delete pkg.version;
 const lists=html.match(/const (?:modules|styles) = \[[\s\S]*?\];/g);
 if(lists?.length!==2)throw Error('Missing renderer lists');
 const names=lists.join('').match(/"[^"]+"/g).map(s=>JSON.parse(s)).filter(n=>/^(?:styles[.\w-]*\.css|mindex\.[.\w-]+\.js|app\.js)$/.test(n)).map(n=>n==='app.js'?'app.runtime.js':n);
 const stream=execFileSync('git',['cat-file','--batch'],{cwd:root,maxBuffer:16*1024**2,
   input:names.map(name=>'HEAD:'+name+'\n').join('')});
 let offset=0;
 const files=names.map(name=>{
   const end=stream.indexOf(10,offset);
   const match=stream.toString('ascii',offset,end).match(/^[0-9a-f]+ blob (\d+)$/);
   if(!match)throw Error('Missing UI asset '+name);
   const data=stream.subarray(end+1,end+1+Number(match[1]));
   offset=end+2+data.length;
   return {name,size:data.length,id:digest(data)};
 });
 const fixed=git('ls-tree','-rz','HEAD').toString().split('\0').filter(line=>{
   const name=line.split('\t')[1];
   return name && !names.includes(name) && /^(electron\/|assets\/|vendor\/|build\/|scripts\/|tools\/shared_media_pack|pnpm-|electron-builder|scripture-editions|mindex\.|remote\.)/.test(name);
 });
 const boot=html.replace(/const (fallbackVersion|compiledAppVersion) = "[\w.-]+";/g,'const $1 = "";');
 return {shell:digest(JSON.stringify([pkg,boot,fixed])),files};
}
module.exports={uiManifest};
if(require.main===module){
 const {identity}=require('./product-identity.cjs');
 const {files,...build}=identity(process.cwd(),{internal:true});
 process.stdout.write(JSON.stringify(build));
}
