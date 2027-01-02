import {api} from './api.mjs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
function packFixture(value){
 const bytes=JSON.stringify(value);
 return [createHash('sha256').update(bytes).digest('hex'),gzipSync(bytes).toString('hex')];
}
// Opt in by launching this server. No production config or account is needed.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync,realpathSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve,extname} from 'node:path';
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare');
const here=fileURLToPath(new URL('.',import.meta.url)),root=resolve(here,'../..');
const config=JSON.parse(readFileSync(here+'wrangler.jsonc','utf8'));
const types={'.webp':'image/webp','.jpg':'image/jpeg','.otf':'font/otf','.ttf':'font/ttf','.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.ico':'image/x-icon'};
export function staticAsset(path,res,lab=false,device=false){
 const file=path==='/'?'index.html':path.slice(1);
 if(!/^(?:[\w.-]+|(?:vendor|assets|styles|fonts)\/[\w./-]+)$/.test(file)||file.includes('..')||!types[extname(file)])throw Error();
 const target=resolve(root,file);
 if(realpathSync(target)!==target)throw Error();
 let content=readFileSync(target);
 if(file==='index.html'){
  // Remove the public catalog prefetch together with the live DB config.
  const html=content.toString()
   .replace("window.MINDEX_BACKEND !== 'd1' && location.origin", "location.origin")
   .replace("window.MINDEX_BACKEND === 'd1' ? 'https://mindex-gateway.mindex-b69.workers.dev' : ", "")
   .replace(/if \(location\.origin === 'https:\/\/min-dex\.github\.io' && !location\.hash && !location\.search &&[^{}]*?\{[^{}]*?globalThis\.mindexPublicIndexBytes = fetch\([^]*?\.catch\(\(\)=>null\);\s*\}/,'')
   .replace(/else window\.MINDEX_SUPABASE = \{[^}]+\};/,
   'else throw Error("Loopback only");').replace('<head>','<head><meta name="mindex-local-d1">');
  if(!html.includes('Loopback only')||!html.includes('<meta name="mindex-local-d1">')||html.includes('.supabase.co')||html.includes('.workers.dev'))throw Error();
  if(device)content=html.replace('<head>','<head><meta name="mindex-device-rpc">');
  else content=(lab?html.replace('<head>','<head><script src="/lab-channel.js"></script>'):html).replace('<title>','<title>[LOCAL D1] ');
 }
 res.setHeader('Content-Type',types[extname(file)]);
 res.end(content);
}
export async function preview(){
 const base={compatibilityDate:config.compatibility_date,compatibilityFlags:config.compatibility_flags,modulesRoot:here};
 const modules=(...names)=>names.map(name=>({type:'ESModule',path:here+name+'.mjs'}));
 const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {...base,name:'local-adapter',serviceBindings:{API:config.name},modules:modules('bridge','direct','operations')},
  {...base,name:config.name,modules:modules('worker','api','rollback-media'),d1Databases:['APP','BIBLE','HISTORY']}
 ]}));
 let origin;
 const server=createServer(async(req,res)=>{
  try{
   if('http://'+req.headers.host!==origin||req.headers.origin&&req.headers.origin!==origin)throw Error();
   const url=new URL(req.url,origin);
   if(url.origin!==origin)throw Error();
   res.setHeader('Cache-Control','no-store');
   res.setHeader('Content-Security-Policy',"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; frame-ancestors 'none'; form-action 'self'");
   if(!url.pathname.startsWith('/rest/v1/')){
    if(req.method!=='GET')throw Error();
    return staticAsset(url.pathname,res);
   }
   if(req.headers.apikey!=='mindex-local-adapter')throw Error();
   const chunks=[];let size=0;
   for await(const chunk of req){size+=chunk.length;if(size>5000000)throw Error();chunks.push(chunk)}
   const result=await mf.dispatchFetch(url.href,{method:req.method,headers:{accept:req.headers.accept||'*/*'},body:size?Buffer.concat(chunks):undefined});
   if(result.headers.has('content-range'))res.setHeader('content-range',result.headers.get('content-range'));
   res.writeHead(result.status,{'Content-Type':'application/json'});
   res.end(Buffer.from(await result.arrayBuffer()));
  }catch{res.writeHead(404);res.end()}
 });
 try{
  for(const name of ['APP','BIBLE','HISTORY']){
   const db=await mf.getD1Database(name,config.name);
   await db.batch(readFileSync(here+name.toLowerCase()+'.sql','utf8').split(';').filter(s=>s.trim()).map(s=>db.prepare(s)));
   if(name==='APP')await api({APP:db}).save({kind:'calendar',id:'test-cal',device:'fixture',requestId:'calendar-first',expected:0,label:'mindex_sunday_calendar',sortKey:'2100-01-01',body:{id:'test-cal',date:'2100-01-01',children_prayer:'old'}});
   if(name==='APP'){
    const store=api({APP:db});
    const put=(kind,body)=>store.save({kind,id:body.id,device:'fixture',requestId:'seed',expected:0,label:'',sortKey:body.date||'',body});
    await put('calendar',{id:'cal-test',date:'2026-12-20',children_prayer:'A'});
    await put('archive',{id:'source-test',service_date:'2020-01-01',raw_payload:{service:{leader:'A'}},updated_at:'initial'});
    await db.prepare("INSERT INTO import_catalog VALUES('archive_items','source-test',?,unhex(?))")
      .bind(...packFixture([{import_source_id:'source-test',id:'item-test',candidate_level:'element',sort_order:1}])).run();
   }
   if(name==='BIBLE')await db.batch(["INSERT INTO translations VALUES ('test','Test',1)","INSERT INTO books VALUES(43,'John','JHN')","INSERT INTO verses VALUES('test',43,3,16,'fixture 16'),('test',43,3,17,'fixture 17')"].map(s=>db.prepare(s)));
   if(name==='BIBLE'){
    const lines=[[16,'fixture 16'],[17,'fixture 17']];
    await db.batch([
     db.prepare("INSERT INTO translations VALUES('testsearch','Search',1)"),
     db.prepare("INSERT INTO scripture_search VALUES('testsearch','JHN',3,?)").bind(JSON.stringify(lines)),
     db.prepare("INSERT INTO scripture_chapters VALUES('testsearch',43,3,?,unhex(?))")
       .bind(...packFixture(lines.map(([verse,text])=>({verse,text,is_active:true}))))
    ]);
   }
  }
  await new Promise((ok,err)=>server.once('error',err).listen(0,'127.0.0.1',ok));
  origin='http://127.0.0.1:'+server.address().port;
  return {origin,close:async()=>{server.close();server.closeAllConnections();await mf.dispose()}};
 }catch(e){await mf.dispose();throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const app=await preview();console.log(app.origin);
 process.once('SIGTERM',app.close);process.once('SIGINT',app.close);
}
