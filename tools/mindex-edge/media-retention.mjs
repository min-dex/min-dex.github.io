// Private operator functions only. The active manifest omits retired keys.
// Keep bytes until the rollback window and every offline reference are retired.
import {verifyObject} from './rollback-media.mjs';
const check=(v,m)=>{if(!v)throw Error(m)};
export async function retireMedia(APP,VIDEO,{path,sha256,requestId}){
 check(typeof requestId==='string'&&/^[a-f0-9-]{36}$/.test(requestId)&&/^[a-f0-9]{64}$/.test(sha256),'invalid retirement');
 const file=await APP.prepare('SELECT * FROM media_objects WHERE path=? AND sha256=?').bind(path,sha256).first();
 check(file,'media version conflict');
 await verifyObject(VIDEO,file);
 await APP.prepare('INSERT INTO reverse_retired(path,sha256,request_id) SELECT path,sha256,? FROM media_objects WHERE path=? AND sha256=? AND (SELECT sealed FROM reverse_window)=0 ON CONFLICT DO NOTHING')
  .bind(requestId,path,sha256).run();
 const marker=await APP.prepare('SELECT * FROM reverse_retired WHERE path=?').bind(path).first();
 check(marker?.sha256===sha256&&marker.request_id===requestId,'retirement conflict or sealed');
 return marker;
}
export async function visibleMedia(APP,path){
 return APP.prepare('SELECT path,sha256,bytes,mime FROM media_objects m WHERE m.path=? AND NOT EXISTS(SELECT 1 FROM reverse_retired r WHERE r.path=m.path)').bind(path).first();
}
export async function verifyRetirements(APP,VIDEO,target){
 const {results}=await APP.prepare('SELECT r.path,r.sha256,r.request_id,m.bytes,m.mime,u.ready FROM reverse_retired r LEFT JOIN media_objects m ON m.path=r.path AND m.sha256=r.sha256 LEFT JOIN reverse_media u ON u.path=r.path').all();
 const hidden=new Set();
 for(const file of results){
  check(file.bytes!=null,'retired object metadata missing');
  await verifyObject(VIDEO,file);
  // A pre-existing source object requires a separate storage-side archive.
  // Never re-open writes with a stale object at a deleted path.
  check(file.ready===1||typeof target.verifyArchive==='function','source archive required');
  if(file.ready!==1)check(await target.verifyArchive(file)===true,'source archive unverified');
  check(!await target.head(file.path),'retired path still visible');
  hidden.add(file.path);
 }
 return hidden;
}
