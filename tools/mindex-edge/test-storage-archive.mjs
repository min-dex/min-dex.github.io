import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {storageTarget} from './rollback.mjs';
import {verifyRetirements} from './media-retention.mjs';
const bytes=Buffer.from('test-media');
const file={path:'a',bytes:bytes.length,mime:'video/mp4',sha256:createHash('sha256').update(bytes).digest('hex')};
const bucket=()=>({
 data:new Map(),
 async download(path){return this.data.has(path)?{data:this.data.get(path)}:{error:{status:404}}},
 async upload(path,value,opts){
  assert.equal(opts.upsert,false);
  assert(!this.data.has(path));
  this.data.set(path,new Blob([value],{type:opts.contentType}));
  return {};
 }
});
const source=bucket(),archive=bucket();
assert.throws(()=>storageTarget(source,source),/separate/);
const target=storageTarget(source,archive);
source.data.set('a',new Blob([bytes],{type:file.mime}));
await assert.rejects(target.verifyArchive(file),/missing/);
assert(await target.archiveCopy(file));
assert(await target.archiveCopy(file));
const db={prepare:()=>({all:()=>({results:[file]})})};
const run=()=>verifyRetirements(db,storageTarget(archive),target);
await assert.rejects(run(),/still visible/);
source.data.clear();
assert((await run()).has('a'));
archive.data.set('a',new Blob([Buffer.alloc(bytes.length)],{type:file.mime}));
await assert.rejects(target.archiveCopy(file),/checksum/);
archive.download=async()=>({error:{status:403}});
await assert.rejects(target.archiveCopy(file),/storage read failed/);
console.log('PASS Storage adapter simulation: copy, retry, stale source, checksum, access denial');
