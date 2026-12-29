import {mirrorRevision} from './drain.mjs';
export async function syncPraise(client,db,apply=false){
 const rpc=async(name,args={})=>{
  const {data,error}=await client.rpc(name,args);
  if(error||!data)throw Error('source unavailable');
  return data;
 };
 const s=await rpc('get_praise_storage_status_v1');
 if(s.phase!=='native')throw Error('unexpected source phase');
 const {entries}=await rpc('get_praise_catalog_index_v1',{expected_epoch:s.epoch,expected_manifest:s.manifest});
 const live=new Map(entries);
 if(!live.size||live.size!==entries.length)throw Error('invalid source index');
 const {results}=await db.prepare("SELECT id,revision FROM heads WHERE kind='praise'").all();
 const dest=new Map(results.map(r=>[r.id,r.revision]));
 const changes=entries.filter(([id,v])=>v!==(dest.get(id)??0));
 const extra=results.filter(r=>!live.has(r.id));
 const ahead=changes.filter(([id,v])=>v<dest.get(id));
 const stats={active:live.size,changes:changes.length,extra:extra.length,ahead:ahead.length};
 if(!apply||!changes.length&&!extra.length)return stats;
 if(extra.length||ahead.length||changes.length>100||await db.prepare("SELECT 1 FROM sqlite_master WHERE name='reverse_window'").first())throw Error('unsafe praise sync');
 for(const [id,revision] of changes){
  const rows=await rpc('get_single_praise_records_v1',{ids:[id]});
  const body=rows[0];
  if(rows.length!==1||body?.id!==id||body.revision!==revision)throw Error('source changed');
  await mirrorRevision(db,{kind:'praise',id,revision,body,label:body.metadata.title||''});
 }
 return syncPraise(client,db,false);
}
