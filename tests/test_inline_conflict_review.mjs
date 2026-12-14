import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const start=source.indexOf('async function runServiceSave('),end=source.indexOf('async function saveService(',start);
test('explicit inline save opens conflict review despite quiet success feedback',async()=>{
 for(const [message,review] of [['REVISION_CONFLICT',true],['ATOMIC_RELOAD_REQUIRED',true],['network lost',false]]){
  const calls=[];const state={saving:false};
  const ctx=vm.createContext({state,activeServiceSavePromise:null,console:{warn(){}},
   emitMonitorSaveEvent(){},beginServiceInputFeedback(){},finishServiceInputFeedback(){},updateSaveState(){},
   saveDirtyServiceTypes:async()=>{},serviceSaveErrorMessage:e=>e.message,showToast:m=>calls.push(m),
   openWorshipConflictReview:async id=>calls.push('review:'+id)});
  vm.runInContext(source.slice(start,end),ctx);ctx.fail=async()=>{throw Error(message)};
  assert.equal(await vm.runInContext('runServiceSave({silent:true,reviewConflict:true,feedbackServiceId:"service"},fail)',ctx),false);
  assert.equal(calls.includes('review:service'),review);assert.equal(state.saving,false);
 }
});

test('database statement timeout is actionable and does not claim success',()=>{
 const start=source.indexOf('function serviceSaveErrorMessage('),end=source.indexOf('let worshipConflictReview',start);
 const ctx=vm.createContext({String});vm.runInContext(source.slice(start,end),ctx);
 const message=vm.runInContext('serviceSaveErrorMessage({code:"57014",message:"canceling statement due to statement timeout"})',ctx);
 assert.match(message,/서버 처리 시간이 초과/);assert.match(message,/입력은 유지/);
});

test('only matching adjacent queued saves share one follow-up and retain remapped IDs',async()=>{
 let finish;
 const ctx=vm.createContext({activeServiceSavePromise:new Promise(resolve=>{finish=resolve})});
 vm.runInContext(source.slice(source.indexOf('const queuedServiceSaves'),source.indexOf('function emitMonitorSaveEvent')),ctx);
 const calls=[],save=(service,opts={})=>ctx.waitForServiceSave(opts,id=>{calls.push([service,id]);return true},'old',service);
 const tasks=Array.from({length:20},()=>save('a'));
 tasks.push(save('b'),save('b',{silent:true}),save('a'));
 finish({itemIds:new Map([['old','new']])});
 assert.ok((await Promise.all(tasks)).every(Boolean));
 assert.deepEqual(calls,[['a','new'],['b','new'],['b','new'],['a','new']]);
});
