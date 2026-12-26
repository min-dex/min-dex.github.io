// Explicit staging-only D1 smoke. Never use this adapter for real input or as a transaction substitute.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {api} from './api.mjs';
const run=promisify(execFile);
const id='test-'+randomUUID();
const call=async(...args)=>JSON.parse((await run('./cf-mindex',[...args,'--json'],{maxBuffer:8*1024*1024})).stdout);
const dbs=await call('d1','list');
const quote=x=>typeof x==='number'?String(x):"'"+x.replaceAll("'","''")+"'";
function db(name,uuid){
 assert.ok(dbs.some(d=>d.name===name && d.uuid===uuid));
 const query=async command=>{
   const r=await call('d1','execute',name,'--remote','--command',command);
   assert.ok(r.every(s=>s.success));return r;
 };
 return {query,batch:stmts=>query(stmts.map(s=>s.sql).join(';')),
   prepare:text=>({bind(...args){
      let i=0;
      const sql=text.replaceAll('?',()=>quote(args[i++]));
      assert.equal(i,args.length);
      const all=async()=>(await query(sql))[0];
      return {sql,all,first:async()=>(await all()).results[0]??null};
   }})};
}
const APP=db('mindex-app','644a04c4-ba37-4bab-88bd-948119ce5af9');
const BIBLE=db('mindex-bible','7f035421-42ae-43c4-a4c0-ec7b366ebd41');
const HISTORY=db('mindex-history','6b752f30-ee7f-48c7-b11f-37fe692b6c8f');
const s=api({APP,BIBLE,HISTORY});
const key=['worship',id];
const input={kind:'worship',id,expected:0,requestId:id,device:'a',label:'합성 테스트',body:{slides:Array.from({length:300},(_,i)=>({i,text:"합성 ' 🎵 "+i}))}};
console.log('Synthetic id',id);
const owned="kind='worship' AND id="+quote(id);
try{
 assert.equal((await s.save(input)).revision,1);
 assert.equal((await s.save(input)).replayed,true);
 const next=['b','c'].map(device=>({...input,device,requestId:device,expected:1,body:{...input.body,device}}));
 const results=await Promise.allSettled(next.map(x=>s.save(x)));
 const winner=results.findIndex(r=>r.value?.revision===2);
 assert.ok(winner>=0);
 const loser=next[1-winner];
 assert.equal(results[1-winner].value?.error,'REVISION_CONFLICT');
 assert.deepEqual((await s.recover(loser.device,...key,loser.requestId)).body,loser.body);
 assert.deepEqual((await s.read(...key)).body,next[winner].body);
 assert.equal((await s.save({...loser,expected:2,requestId:'reviewed'})).revision,3);
 assert.deepEqual((await s.read(...key,1)).body,input.body);
 assert.deepEqual(await s.scripture('test',1,1),[]);
 assert.equal(await s.read(...key,99),null);
 console.log('PASS remote D1 via CLI, local handler, 300 slides, conflict, retry, recovery, history, Bible');
}finally{
 const tables=['recovery','heads','revisions'];
 await APP.query(tables.map(t=>'DELETE FROM '+t+' WHERE '+owned).join(';'));
 const checks=await APP.query(tables.map(t=>'SELECT count(*) n FROM '+t+' WHERE '+owned).join(';'));
 assert.equal(checks.length,3);assert.ok(checks.every(r=>r.results[0].n===0));
 console.log('PASS removed only this synthetic fixture');
}
