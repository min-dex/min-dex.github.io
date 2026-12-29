// Opt-in synthetic test. Refuse any database except the Mindex contract lab.
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
export async function remoteFence({media=false}={}){
 const {account_id,d1_databases:[db],compatibility_date}=JSON.parse(await readFile('lab.jsonc','utf8'));
 if(account_id!=='b69a97186296f577c292b0cfce481aea'||process.env.CLOUDFLARE_ACCOUNT_ID!==account_id||
    db.database_name!=='mindex-contract-lab-141'||db.database_id!=='28ef374a-6cd0-4d5c-b4a0-85caac7531f1')throw Error('wrong test account');
 const dir=await mkdtemp(join(tmpdir(),'mindex-fence-')),configPath=join(dir,'wrangler.jsonc');
 const prefix='f'+randomUUID().replaceAll('-','')+'_';
 const tables='reverse_direct_count reverse_direct_seed reverse_direct reverse_retired reverse_members reverse_groups reverse_window reverse_events reverse_base reverse_owners reverse_media worship_replay operation_receipts heads recovery media_objects imported_state import_catalog revisions'.split(' ');
 const names=new RegExp('\\b('+tables.join('|')+'|reverse_\\w+|recovery_by_time|device_entries|list_by_date)\\b','g');
 let proxy,client;
 const close=async()=>{
  try{
   if(client){
    await client.batch(tables.map(t=>client.prepare('DROP TABLE IF EXISTS '+prefix+t)));
    if(await client.prepare("SELECT name FROM sqlite_master WHERE instr(name,?)=1").bind(prefix).first())throw Error('incomplete cleanup');
    console.log('PASS synthetic namespace removed');
   }
  }finally{await proxy?.dispose();await unlink(configPath);await rmdir(dir).catch(()=>{})}
 };
 await writeFile(configPath,JSON.stringify({account_id,name:'mindex-fence-check',compatibility_date,d1_databases:[{...db,remote:true}],r2_buckets:media?[{binding:'BUCKET',bucket_name:'mindex-contract-lab-141',remote:true}]:[]}),{mode:0o600});
 try{
  const {getPlatformProxy}=await import('wrangler');
  proxy=await getPlatformProxy({configPath,persist:false,remoteBindings:true,envFiles:[]});
  const d=proxy.env.APP;
  if(!await d.prepare("SELECT 1 FROM sqlite_master WHERE name='lab_events'").first())throw Error('lab not available');
  if(await d.prepare('SELECT 1 FROM sqlite_master WHERE instr(name,?)=1').bind(prefix).first())throw Error('namespace collision');
  client=d;
  console.log('PASS remote D1 contract lab binding',prefix);
  return {close,BUCKET:proxy.env.BUCKET,prefix,APP:{prepare:q=>d.prepare(q.replace(names,n=>prefix+n)),batch:qs=>d.batch(qs)}};
 }catch(e){await close();throw e}
}
