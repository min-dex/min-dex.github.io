import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {issueUpload} from './r2-ticket.mjs';
import {putVideo} from './r2-upload.mjs';
const origin='https://test.invalid',service=randomUUID(),element=randomUUID();
const path='services/'+service+'/'+element+'/1234567890123-lab.mp4';
const env={SIGN_ORIGIN:origin,TEST_R2_ID:randomUUID(),TEST_R2_SECRET:randomUUID()};
const data={path,size:38618184,type:'video/mp4'};
function issue(payload,auth=()=>true,config=env,from=origin){
 const body=JSON.stringify(payload);
 return issueUpload(new Request(origin+'/lab/r2-ticket',{method:'POST',headers:{Origin:from,'Content-Type':'application/json','Content-Length':String(Buffer.byteLength(body))},body}),config,auth);
}
assert.equal((await issue(data,()=>false)).status,403);
assert.equal((await issue(data,()=>true,{SIGN_ORIGIN:origin})).status,503);
assert.equal((await issue(data,()=>true,env,'https://other.invalid')).status,403);
for(const invalid of [{path:'../bad'},{size:52428801},{type:'text/plain'}])assert.equal((await issue({...data,...invalid})).status,400);
let calls=0;
const file=new File(['test'],'lab.mp4',{type:data.type});
const original=globalThis.fetch;
try{
 globalThis.fetch=async (target,options)=>{
  calls++;
  if(calls===1){
   assert.equal(target,'/lab/r2-ticket');
   assert.deepEqual(JSON.parse(options.body),{...data,size:file.size});
   return issue(JSON.parse(options.body),(_,a,b)=>a===service&&b===element);
  }
  assert.equal(options.body,file);
  assert.equal(options.method,'PUT');
  assert.equal(options.credentials,'omit');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers['If-None-Match'],'*');
  assert.equal(target.searchParams.get('X-Amz-Expires'),'300');
  assert.equal(target.searchParams.get('X-Amz-SignedHeaders'),'content-length;content-type;host;if-none-match');
  return new Response(null,{status:200});
 };
 assert.equal((await putVideo(path,file)).path,path);
 assert.equal(calls,2);
}finally{globalThis.fetch=original}
console.log('PASS isolated ticket, exact target, denial, expiry configuration and direct PUT contract');
