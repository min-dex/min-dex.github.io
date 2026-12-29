import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {staticAsset} from './preview.mjs';
import gateway from './device-access.mjs';
export async function browserCheck(sid,env){
 let origin;
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,origin);
   if(url.origin!==origin)throw Error();
   if(req.method==='GET'&&!url.pathname.startsWith('/rest/'))return staticAsset(url.pathname,res,false,true);
   if(req.headers.origin!==origin&&(req.headers.origin||!['GET','HEAD'].includes(req.method)))throw Error();
   if(req.headers.apikey||req.headers.authorization)throw Error();
   const chunks=[];for await(const part of req)chunks.push(part);
   const r=await gateway.fetch(new Request('https://fixture.invalid'+url.pathname+url.search,{
    headers:{...req.headers,origin},method:req.method,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),{...env,APP_ORIGIN:origin});
   res.writeHead(r.status,{'Content-Type':'application/json'});res.end(Buffer.from(await r.arrayBuffer()));
  }catch{res.writeHead(404);res.end()}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 origin='http://127.0.0.1:'+server.address().port;
 try{
  const code=await new Promise((ok,fail)=>spawn('python3',['fence-browser.py',origin,sid],{stdio:'inherit'}).on('exit',ok).on('error',fail));
  if(code!==0)throw Error('browser check failed');
 }finally{server.close();server.closeAllConnections()}
}
