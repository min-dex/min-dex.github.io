// Explicitly opt in. Only create random synthetic markers, never use a service path.
import {createClient} from '@supabase/supabase-js';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {storageTarget} from './rollback.mjs';
import {verifyObject} from './rollback-media.mjs';
import {remoteFence} from './test-remote-fence.mjs';
if(process.argv[2]!=='--mindex-synthetic')throw Error('opt-in required');
globalThis.window={};
await import('../../mindex.public-config.js');
const {url,anonKey}=window.MINDEX_SUPABASE;
delete globalThis.window;
assert.equal(new URL(url).origin,'https://tdulobbnppmpiqqxbvqy.supabase.co');
const storage=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}).storage.from('mindex-worship-media');
const bytes=Buffer.from('mindex-probe-'+randomUUID());
const path='migration-check/'+randomUUID()+'/probe.txt';
const file={path,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,mime:'text/plain'};
const target=storageTarget(storage);
const {BUCKET,close}=await remoteFence({media:true});
let owned=false,backed=false;
async function put(){
 await target.put(path,bytes,{sha256:file.sha256,httpMetadata:{contentType:file.mime}});
 owned=true;
 await verifyObject(target,file);
}
async function remove(){
 assert(owned);
 await verifyObject(target,file);
 const {data,error}=await storage.remove([path]);
 if(error||data?.length!==1)throw Error('marker removal failed');
 owned=false;
}
try{
 assert(!await BUCKET.head(path));
 await put();
 console.log('PASS Supabase marker create and checksum');
 assert(await BUCKET.put(path,bytes,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:file.mime},sha256:file.sha256}));
 backed=true;
 await verifyObject(BUCKET,file);
 await remove();
 assert.equal(await target.head(path),null);
 console.log('PASS Supabase absent after removal, R2 verified');
 const o=await BUCKET.get(path);
 await target.put(path,o.body,{sha256:file.sha256,httpMetadata:o.httpMetadata});
 owned=true;
 await verifyObject(target,file);
 await assert.rejects(put(),/create failed/);
 await verifyObject(target,file);
 console.log('PASS R2 to Supabase restore, duplicate create refused');
}finally{
 try{
  if(owned)await remove();
  const listed=await storage.list(path.slice(0,path.lastIndexOf('/')));
  assert(!listed.error&&listed.data.length===0);
  console.log('PASS Supabase synthetic folder empty');
  if(backed){
   await verifyObject(BUCKET,file);
   await BUCKET.delete(path);
   assert(!await BUCKET.head(path));
   console.log('PASS R2 synthetic marker removed');
  }
 }finally{await close()}
}
