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
