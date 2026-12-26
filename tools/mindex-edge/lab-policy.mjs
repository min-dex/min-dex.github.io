// Evaluate the checked-in Supabase storage policy, with no production connection.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {PGlite}=createRequire(import.meta.url)('@electric-sql/pglite');
const db=new PGlite();
try{
 await db.exec(`create role anon;create role authenticated;create schema storage;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to anon,authenticated;
 grant select,insert,update,delete on storage.objects to anon,authenticated;`);
 await db.exec(readFileSync(new URL('../../migrations/2026-08-01-worship-media-storage.sql',import.meta.url),'utf8'));
 const [bucket]=(await db.query('select * from storage.buckets')).rows;
 assert.equal(bucket.public,true);assert.equal(Number(bucket.file_size_limit),52428800);
 for(const role of ['anon','authenticated']){
  await db.exec('set role '+role);
  await db.exec("insert into storage.objects values('mindex-worship-media','a')");
  assert.equal((await db.query('select * from storage.objects')).rows.length,1);
  assert.equal((await db.query("update storage.objects set name='b'")).affectedRows,1);
  await assert.rejects(db.exec("insert into storage.objects values('other','b')"),/row-level security/);
  assert.equal((await db.query('delete from storage.objects')).affectedRows,1);
  await db.exec('reset role');
  console.log(role,'PASS media CRUD, other bucket blocked');
 }
}finally{await db.close()}
