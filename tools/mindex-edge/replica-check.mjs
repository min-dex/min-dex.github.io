// Offline guard for Supabase SQL Editor JSON exports. No network, mutation or secrets.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
const categories=['other','services','shared','song-audio'];
const nat=x=>{assert(Number.isSafeInteger(x)&&x>=0,'Expected nonnegative integer');return x};
export function checkMedia(rows) {
 assert.deepEqual(rows.map(r=>r.category).sort(),categories);
 let count=0,bytes=0;
 const groups={};
 for(const r of rows){
  assert.equal(r.incomplete,0);
  assert.match(r.fingerprint,/^[0-9a-f]{64}$/);
  assert(nat(r.largest)<=nat(r.bytes));
  assert(nat(r.objects)>0);
  count+=r.objects;bytes+=r.bytes;
  groups[r.category]={objects:r.objects,bytes:r.bytes,fingerprint:r.fingerprint};
 }
 return {count,bytes,groups};
}
export function checkTables(rows,plan){
 const byTable=new Map();
 for(const row of rows){
  const key=row.schemaname+'.'+row.tablename;
  assert(!byTable.has(key),'Duplicate table');
  byTable.set(key,nat(row.records));
 }
 const assigned=new Set(),totals={};
 for(const [group,tables] of Object.entries(plan)){
  totals[group]=0;
  for(const key of tables){
   assert(!assigned.has(key),'Overlapping rules for '+key);
   assert(byTable.has(key),'Missing table '+key);
   assigned.add(key);
   totals[group]+=byTable.get(key);
  }
 }
 assert.equal(assigned.size,byTable.size,'Unclassified tables require review');
 return totals;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const read=f=>JSON.parse(readFileSync(f,'utf8'));
 const [tables,media,second]=process.argv.slice(2);
 assert(tables&&media,'node replica-check.mjs counts.json media.json [later-media.json]');
 const source=checkMedia(read(media));
 const totals=checkTables(read(tables),read(new URL('./replica-plan.json',import.meta.url)));
 if(second)assert.deepEqual(checkMedia(read(second)),source,'Source media changed. Reconcile before copying.');
 console.log({totals,objects:source.count,bytes:source.bytes,sourceMediaCompared:!!second});
}
