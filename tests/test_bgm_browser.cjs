const assert=require('node:assert/strict');
const {source,createBridge}=require('../electron/bgm/bridge.cjs');
assert.deepEqual(source('https://youtu.be/abcdefghijk?t=60'),{video:'abcdefghijk'});
assert.deepEqual(source('https://www.youtube.com/watch?v=abcdefghijk&list=PL0123456789'),{list:'PL0123456789'});
for(const bad of ['file:///tmp/x','https://youtube.com.example.org/watch?v=abcdefghijk','https://youtu.be/short']){
  assert.throws(()=>source(bad));
}
(async()=>{
 const bridge=await createBridge(()=>{});
 try{
  const url=path=>new URL(path,bridge.url);
  const origin=url('.').origin;
  assert.equal((await fetch(url('/'))).status,404);
  assert.equal((await fetch(url('events'),{headers:{origin:'https://example.org'}})).status,404);
  assert.equal(bridge.command('play'),false);
  const reader=(await fetch(url('events'))).body.getReader();
  await reader.read();
  assert.equal(bridge.command('play'),false);
  const report=s=>fetch(url('state/'+s),{method:'POST',headers:{origin}});
  assert.equal((await report('ready')).status,204);
  assert.equal(bridge.command('open','https://example.org'),false);
  assert.equal(bridge.command('volume',101),false);
  for(const action of ['cue','previous','next','pause','stop']){
   assert(bridge.command(action,'https://youtu.be/abcdefghijk'));
   assert.equal(JSON.parse(Buffer.from((await reader.read()).value).toString().slice(6)).action,action);
  }
  await report('hidden');
  assert.equal(bridge.command('play'),false);
  await reader.cancel();
  console.log('PASS loopback player and scoped commands');
 }finally{bridge.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
