import {createClient} from '@supabase/supabase-js';
import {getPlatformProxy} from 'wrangler';
import {readFile,mkdtemp,writeFile,unlink,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {followPublic} from './public-sync.mjs';
const {account_id,d1_databases:[db],compatibility_date}=JSON.parse(await readFile('wrangler.jsonc','utf8'));
if(account_id!=='b69a97186296f577c292b0cfce481aea'||process.env.CLOUDFLARE_ACCOUNT_ID!==account_id||db.database_id!=='644a04c4-ba37-4bab-88bd-948119ce5af9'||db.database_name!=='mindex-app')throw Error('wrong replica');
globalThis.window={};
await import('../../mindex.public-config.js');
const {url,anonKey}=window.MINDEX_SUPABASE;
delete globalThis.window;
if(new URL(url).origin!=='https://tdulobbnppmpiqqxbvqy.supabase.co')throw Error('wrong source');
const client=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
const dir=await mkdtemp(tmpdir()+'/mindex-sync-'),configPath=dir+'/wrangler.jsonc';
let proxy;
try{
 await writeFile(configPath,JSON.stringify({account_id,compatibility_date,name:'mindex-sync-check',d1_databases:[{...db,remote:true}]}),{mode:0o600});
 proxy=await getPlatformProxy({configPath,persist:false,envFiles:[],remoteBindings:true,envFiles:[]});
 if(process.argv.includes('--praise-only')){
  const {syncPraise}=await import('./praise-sync.mjs');
  const stats=await syncPraise(client,proxy.env.APP,process.argv.includes('--apply-replica'));
  console.log(stats);
  if(stats.changes||stats.extra)process.exitCode=2;
 }else{
 if(process.argv.includes('--apply-replica')){
  await followPublic(client,proxy.env.APP,{rounds:1,apply:true});
 }
 await followPublic(client,proxy.env.APP,{rounds:2,interval:10000,apply:false});
 }
}finally{await proxy?.dispose();await unlink(configPath);await rmdir(dir)}
