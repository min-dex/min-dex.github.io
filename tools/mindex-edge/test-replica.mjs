import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {checkTables,checkMedia} from './replica-check.mjs';
const {PGlite}=createRequire(import.meta.url)('@electric-sql/pglite');
const plan=JSON.parse(readFileSync('replica-plan.json'));
const tables=Object.values(plan).flat().map(key=>{
 const [schemaname,tablename]=key.split('.');
 return {schemaname,tablename,records:1};
});
assert.equal(tables.length,77);
assert.equal(checkTables(tables,plan).exclude,11);
assert.throws(()=>checkTables(tables.slice(1),plan));
assert.throws(()=>checkTables([...tables,{schemaname:'public',tablename:'new_table',records:1}],plan));
assert.throws(()=>checkTables([...tables,tables[0]],plan));
const db=new PGlite();
try{
 await db.exec(`create schema storage;
 create table storage.objects(bucket_id text,name text,metadata jsonb,updated_at timestamptz);
 insert into storage.objects select 'mindex-worship-media',n,'{"size":10,"eTag":"v1"}',now() from unnest(array['services/가','shared/a','song-audio/b','x/c']) n;`);
 const read=async()=>checkMedia((await db.query(readFileSync('replica-media.sql','utf8'))).rows);
 const before=await read();
 assert.equal(before.count,4);assert.equal(before.bytes,40);
 await db.exec("update storage.objects set name='shared/b' where name='shared/a'");
 assert.notDeepEqual(await read(),before);
 await db.exec("update storage.objects set metadata='{}' where name='shared/b'");
 await assert.rejects(read());
 console.log('PASS table classification, drift, duplicate, media fingerprint, missing metadata');
}finally{await db.close()}

import {compareSnapshots} from './replica-delta.mjs';
import {gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const row=(id,body,revision=1)=>{
 const raw=JSON.stringify(body);
 return {kind:'calendar',id,revision,doc:gzipSync(raw).toString('hex'),
   sha256:createHash('sha256').update(raw).digest('hex')};
};
const baseline=row('one',{a:1,b:2});
assert.equal(compareSnapshots([baseline],[row('one',{b:2,a:1})]).differences,0);
const delta=compareSnapshots([baseline,row('two',[1,2]),row('three',{},2),row('four',{})],
 [row('one',{a:1,b:3}),row('two',[2,1]),row('three',{}),row('five',{})]);
assert.equal(delta.differences,5);
assert.deepEqual(delta.counts.calendar,{drift:2,behind:1,missing:1,replicaOnly:1});
assert.equal(compareSnapshots([baseline],[row('one',{},2)]).counts.calendar.ahead,1);
assert.throws(()=>compareSnapshots([baseline,baseline],[baseline]),/Duplicate/);
assert.throws(()=>compareSnapshots([baseline],[{...baseline,sha256:'bad'}]),/checksum/);
assert.throws(()=>compareSnapshots([baseline],[]),/Empty/);
console.log('PASS snapshot checksums, duplicate keys, same-revision changes and ordered arrays');
