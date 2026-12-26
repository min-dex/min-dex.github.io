import assert from 'node:assert/strict';
import {preview} from './preview.mjs';
import stage from './pages-stage.mjs';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {gzipSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
const hash=x=>createHash('sha256').update(x).digest('hex');
const ids=Array.from({length:43},(_,i)=>'SONG-CONT-'+String(i+1).padStart(4,'0')+'-0001');
const app=await preview();
const env={ORIGIN:app.origin,EXPIRES:Date.now()+90000,PROOF:hash('Bearer '+'b'.repeat(64)),
 ENVELOPE:hash('c'.repeat(64)+'\n'+JSON.stringify({ids})), BATCH:hash(JSON.stringify({ids})),APP:{
  prepare(){return {bind:id=>id}},
  async batch(keys){return keys.map(id=>{
   const text=JSON.stringify({body:{id,revision:1,metadata:{},content:{}}});
   return {meta:{rows_read:1,rows_written:0,served_by_colo:'TEST'},results:[{sha256:hash(text),packed:gzipSync(text).toString('hex')}]};
  })}
 }};
const site='https://mindex-kr-route-000000000000.pages.dev';
const body=JSON.stringify({ids});
const key='b'.repeat(64);
const base={origin:site,apikey:key,authorization:'Bearer '+key,
 'content-type':'application/json','content-length':String(body.length)};
for(const patch of [{origin:'https://other.invalid'},{apikey:''},{apikey:'d'.repeat(64)},
 {authorization:''},{authorization:'Bearer '+'f'.repeat(64)},{cookie:'test=1'},
 {'content-type':'text/plain'}]){
 const response=await stage.fetch({method:'POST',url:site+'/rest/v1/rpc/get_single_praise_records_v1',
  headers:new Headers({...base,...patch}),cf:{country:'KR'},text:async()=>body},
  {...env,SITE:site,APP:{prepare(){throw Error('Rejected request reached D1')}}});
 assert.equal(response.status,404);
}
const server=createServer(async(req,res)=>{
 const data=[];
 for await(const chunk of req)data.push(chunk);
 const headers=new Headers(req.headers);
 if(headers.get('origin')==='http://127.0.0.1:'+server.address().port)headers.set('origin',site);
 const out=await stage.fetch({method:req.method,url:site+req.url,headers,
   cf:{country:'KR',colo:'TEST',clientAcceptEncoding:'gzip'},text:async()=>Buffer.concat(data).toString()},headers.has('apikey')||req.method==='OPTIONS'?{...env,SITE:site}:env);
 res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));
});
try{
 server.listen(0,'127.0.0.1');
 await once(server,'listening');
 const child=spawn('python3',['-B','-c',`from pages_bench import measure
measure('${app.origin}','http://127.0.0.1:${server.address().port}',${JSON.stringify(ids)},'Bearer '+'b'*64,1,nonce='c'*64)
measure('${app.origin}','http://127.0.0.1:${server.address().port}',${JSON.stringify(ids)},'Bearer '+'b'*64,1,same_site=True)`],{stdio:'inherit'});
 const [status]=await once(child,'exit');
 if(status!==0)throw Error('Browser probe failed');
}finally{server.close();await app.close()}
