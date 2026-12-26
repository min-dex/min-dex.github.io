// Usage: NODE_PATH=... node edge/test.mjs /path/to/tools/mindex-edge
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {testAccess} from './test-access.mjs';
import {handlePraiseRequest} from './gateway.mjs';
import {indexSong} from './indexer.mjs';
const {Miniflare,convertV4MiniflareOptions}=createRequire(import.meta.url)('miniflare');
const here=fileURLToPath(new URL('.',import.meta.url));
const src=resolve(process.argv[2]||here+'/../../mindex-edge');
const modules=(root,names)=>names.map(path=>({type:'ESModule',path,contents:readFileSync(resolve(root,path),'utf8')}));
const config={compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat']};
const mf=new Miniflare(convertV4MiniflareOptions({workers:[
  {...config,name:'tester',modules:true,serviceBindings:{API:'catalog',STORE:'store',EXTERNAL:'external'},
   script:`export default {async fetch(req,env){
    const [op,...args]=await req.json();
    if(op==='external')return env.EXTERNAL.fetch(...args);
    if(op==='public')return env.API.fetch('https://internal.invalid/v1/praise/songs');
    if(op==='api')return env.API.read(...args);
    return Response.json(await env.STORE[op](...args))
   }}`},
  {...config,name:'external',bindings:{TENANT_ID:'demo',API_ORIGIN:'https://api.example',WEB_ORIGINS:'https://score.example'},
    serviceBindings:{CATALOG:'catalog'},d1Databases:{ACCESS:'access'},
    modules:modules(here,['external.mjs','access.mjs','gateway.mjs'])},
  {...config,name:'catalog',bindings:{TENANT_ID:'demo'},serviceBindings:{STORE:'store'},d1Databases:{APP:'app'},
    modules:modules(here,['worker.mjs','projection.mjs'])},
  {...config,name:'store',d1Databases:{APP:'app',BIBLE:'bible',HISTORY:'history'},
    modules:modules(src,['worker.mjs','api.mjs','rollback-media.mjs'])}
]}));
const rpc=(...args)=>mf.dispatchFetch('http://localhost/',{method:'POST',body:JSON.stringify(args)});
const user={tenantId:'demo',subject:'test',scopes:['catalog.read','lyrics.read']};
let count=0;
async function get(path,status=200,who=user) {
  const r=await rpc('api','/v1/praise/'+path,who);
  assert.equal(r.status,status,path);
  const body=await r.json();
  assert.ok(!JSON.stringify(body).includes('PRIVATE'));
  count++;
  if(process.argv.includes('--samples'))console.log(JSON.stringify({path:'/praise/'+path,method:'GET',type:'application/json',status,body}));
  return body;
}
try {
  const db=await mf.getD1Database('APP','catalog');
  for(const path of [src+'/app.sql',here+'/catalog.sql']) {
    const sql=readFileSync(path,'utf8').replace(/^--.*$/gm,'').split(';').filter(x=>x.trim());
    await db.batch(sql.map(s=>db.prepare(s)));
  }
  const store={read:async(...args)=>(await rpc('read',...args)).json()};
  async function seed(id,name,expected=0){
    const body={id,revision:expected+1,metadata:{title:'새 아침',private:'PRIVATE',
      metadata:{composer:'작곡자',selection_guidance:[{key:'D'}],presenter_form:{forms:['V1','C','C']}}},
      content:{name,forms:[{part_type:'Verse',part_number:1,lyrics:'연습용 첫 줄\n\n두 번째 줄'},{label:'C',lyrics:'후렴'}],
        metadata:{bpm_note:'PRIVATE'},audio_set:{audioUrl:'PRIVATE'}}};
    const r=await rpc('save',{kind:'praise',id,label:name,expected,body,requestId:crypto.randomUUID(),device:'test-device'});
    assert.equal(r.status,200);
  }
  const v1={policyRevision:1,sourceId:'SONG-CONT-0001-0001',versionId:'v1',allowLyrics:true};
  const v2={policyRevision:1,sourceId:'SONG-CONT-0001-0002',versionId:'v2'};
  const v3={policyRevision:1,sourceId:'SONG-HYMN-T123-0001',versionId:'v3'};
  const song={songId:'s1',title:'새 아침',revision:1,versions:[v1,v2],relatedSongIds:['s2']};
  await seed(v1.sourceId,'Default');await seed(v2.sourceId,'합창');await seed(v3.sourceId,'통일');
  await indexSong(db,store,{songId:'s2',title:'새 아침',revision:1,versions:[v3]});
  await indexSong(db,store,song);
  await indexSong(db,store,song);
  await testAccess(mf,rpc);
  assert.equal((await rpc('public')).status,404);
  const catalog={read:(path,who)=>rpc('api',path,who)};
  const req=new Request('https://local.invalid/v1/praise/songs?q=합창',{headers:{'X-Scopes':'catalog.read'}});
  assert.equal((await handlePraiseRequest(req,catalog)).status,401);
  assert.equal((await handlePraiseRequest(req,catalog,async()=>null)).status,401);
  assert.equal((await handlePraiseRequest(new Request(req,{method:'POST'}),catalog,async()=>user)).status,405);
  const result=await handlePraiseRequest(req,catalog,async()=>user);
  assert.equal((await result.json()).items[0].songId,'s1');
  await get('songs',401,null);
  await get('songs',404,{...user,tenantId:'elsewhere'});
  await get('songs',403,{...user,scopes:[]});
  await get('versions/v1',403,{...user,scopes:['catalog.read']});
  await get('versions/v2',403);
  const page=await get('songs?q=새아침&limit=1');
  assert.deepEqual(page.items[0].relatedSongIds,['s2']);
  assert.equal((await get('songs?q=새아침&cursor='+page.nextCursor)).items[0].songId,'s2');
  await get('versions?q=새아침&cursor='+page.nextCursor,400);
  await get('songs?limit=0',400);
  assert.equal((await get('songs?q=합창')).items.length,1);
  assert.equal((await get('songs/s1')).songId,'s1');
  assert.equal((await get('songs/s1/versions')).items.length,2);
  const found=await get('versions?q=통일');
  assert.deepEqual(found.items[0].hymnal,{edition:'unified',number:123});
  assert.ok(!JSON.stringify(found).includes('후렴'));
  assert.deepEqual(await get('legacy-records/'+v1.sourceId),{songId:'s1',versionId:'v1'});
  const detail=await get('versions/v1');
  assert.deepEqual(detail.form,['V1','C','C']);
  assert.equal(detail.sections[0].lyrics,'연습용 첫 줄\n\n두 번째 줄');
  assert.deepEqual(detail.suggestedKeys,['D']);
  assert.equal(detail.key,null);
  assert.equal(detail.versionName,'Default');
  await assert.rejects(indexSong(db,store,{...song,versions:[{...v1,sourceId:v2.sourceId}]}));
  await seed(v1.sourceId,'수정본',1);
  assert.equal((await get('versions/v1',503)).code,'CATALOG_REFRESH_REQUIRED');
  assert.equal((await get('versions?q=Default')).items.length,0);
  await indexSong(db,store,song);
  assert.equal((await get('versions/v1')).versionName,'수정본');
  await indexSong(db,store,{...song,versions:[{...v1,allowLyrics:false,policyRevision:2},v2]});
  await assert.rejects(indexSong(db,store,song));
  await get('versions/v1',403);
  await assert.rejects(indexSong(db,store,{...song,title:'stale'}));
  assert.equal((await get('songs/s1')).title,song.title);
  console.error('PASS private Worker + D1 + stage RPC, '+count+' responses');
} finally {await mf.dispose()}
