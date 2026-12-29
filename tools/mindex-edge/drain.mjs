// Trusted coordinator only. Mark a source stamp clean after durable target readback.
// No cursor by timestamp/sequence: an earlier event can still be uncommitted.
import {isDeepStrictEqual as same} from 'node:util';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
const digest=b=>createHash('sha256').update(b).digest('hex');
export async function mirrorRevision(db,{kind,id,revision,label='',sortKey='',body}){
 if(!['worship','bulletin','schedule','template','praise'].includes(kind)||!id||
   !Number.isSafeInteger(revision)||revision<1||Number(body?.revision)!==revision)throw Error('invalid source');
 const raw=Buffer.from(JSON.stringify({label,sortKey,body})),sha=digest(raw);
 const packed=gzipSync(raw,{level:4});
 if(raw.length>4194304||packed.length>950000)throw Error('snapshot too large');
 const read=()=>db.prepare('SELECT r.revision,r.sha256,hex(r.payload) AS data FROM heads h JOIN revisions r USING(kind,id,revision) WHERE h.kind=? AND h.id=?').bind(kind,id).first();
 const old=await read();
 if((old?.revision??0)>revision)throw Error('target ahead');
 if((old?.revision??0)<revision){
  await db.batch([
   db.prepare("INSERT INTO revisions(kind,id,revision,request_id,sha256,payload) VALUES(?,?,CASE WHEN coalesce((SELECT revision FROM heads WHERE kind=? AND id=?),0)=? THEN ? ELSE NULL END,?,?,?)")
    .bind(kind,id,kind,id,old?.revision??0,revision,'import-'+sha,sha,packed),
   db.prepare("INSERT INTO heads VALUES(?,?,?,?,?,unixepoch()) ON CONFLICT(kind,id) DO UPDATE SET revision=excluded.revision,label=excluded.label,sort_key=excluded.sort_key,updated_at=excluded.updated_at")
    .bind(kind,id,revision,label,sortKey)
  ]);
 }
 const row=await read();
 const bytes=gunzipSync(Buffer.from(row.data,'hex'),{maxOutputLength:4194304});
 if(row.revision!==revision||digest(bytes)!==row.sha256||!same(JSON.parse(bytes).body,body))throw Error('replica mismatch');
}
export async function drain(pg,deliver,{limit=100,requireFrozen=false}={}){
 if(!Number.isInteger(limit)||limit<1||limit>500)throw Error('invalid batch');
 const {rows:[control]}=await pg.query('select frozen from mindex_cutover.control where singleton');
 if(!control||(requireFrozen&&!control.frozen))throw Error('source not frozen');
 const {rows}=await pg.query('select relation_name,identity_key,stamp from mindex_cutover.dirty order by relation_name,identity_key limit $1',[limit]);
 let acknowledged=0;
 for(const {relation_name:relation,identity_key:key,stamp} of rows){
  if(await deliver({relation,key,stamp})!==true)throw Error('readback required');
  const ack=await pg.query('delete from mindex_cutover.dirty where relation_name=$1 and identity_key=$2 and stamp=$3',[relation,key,stamp]);
  acknowledged+=ack.rowCount;
 }
 const {rows:[{pending}]}=await pg.query('select count(*)::int as pending from mindex_cutover.dirty');
 return {acknowledged,pending};
}
