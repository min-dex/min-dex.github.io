// Exercise the installed client's real query and Worker routing without network or church data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {gzipSync} = require('node:zlib');
const {createHash} = require('node:crypto');
const source = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');

async function run() {
  const {default:gateway} = await import('../tools/mindex-edge/edge-gateway.mjs');
  const {deviceFetch} = await import('../mindex.device-fetch.mjs');
  globalThis.MINDEX_BACKEND = 'd1';
  globalThis.location = new URL('https://min-dex.github.io/');
  globalThis.localStorage = {getItem:()=>null};
  const endpoint = 'https://mindex-gateway.mindex-b69.workers.dev';
  const seen = [];
  const APP = {prepare(sql){
    assert.match(sql,/^SELECT .* FROM revisions WHERE kind=/);
    return {bind(kind,id){
      assert.equal(kind,'worship');
      const raw = JSON.stringify({body:{service:{id},sections:[{id:'s',service_id:id}],
        elements:[{id:'e',section_id:'s'}],slides:id==='empty'?[]:
          [2,1].map(n=>({id:'slide'+n,element_id:'e',sort_order:n}))}});
      return {first:async()=>({packed:gzipSync(raw).toString('hex'),sha256:createHash('sha256').update(raw).digest('hex')})};
    }};
  }};
  globalThis.fetch = async req=>{
    assert.equal(req.method,'GET');
    assert.equal(new URL(req.url).origin,endpoint);
    req.headers.set('origin',location.origin);
    const response = await gateway.fetch(req,{APP,CUTOVER:'active',ROLLBACK_CAPTURE:'1'});
    seen.push([new URL(req.url).pathname,response.status]);
    return response;
  };
  const sdk = vm.runInThisContext(source('vendor/supabase-js.min.js')+'\nsupabase');
  const client = sdk.createClient(endpoint,'fixture',{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:deviceFetch(endpoint)}});
  const state = {client,worshipElements:[],loadedWorshipPresenterServiceIds:new Set(),worshipPresenterSlides:{}};
  const app = source('app.js');
  const ctx = vm.createContext({state,shouldDeferPastWorshipServiceLoad:()=>false,
    worshipPresenterSlideLoadPromises:new Map(),normalizeWorshipPresenterSlide:row=>row,
    refreshPresenterForService:(_,options)=>assert.equal(options.publish,false)});
  for(const name of ['fetchSupabasePaged','groupWorshipPresenterSlides','loadWorshipPresenterSlides']){
    const code=app.match(new RegExp('(?:async )?function '+name+'\\([^]*?\\n\\}'));
    assert.ok(code,name);
    vm.runInContext(code[0],ctx);
  }
  for(const id of ['empty','stored','stored'])await ctx.loadWorshipPresenterSlides(id);
  assert.deepEqual(seen,Array(2).fill(['/rest/v1/mindex_worship_presenter_slides',200]));
  assert.equal(state.worshipPresenterSlides.empty.length,0);
  assert.deepEqual(Array.from(state.worshipPresenterSlides.stored,s=>s.slide_id),['slide1','slide2']);
  console.log('PASS Presenter loader through bundled SDK, device transport and active gateway');
  // Check query operators as well as names. The allowlist alone cannot catch unsupported filters.
  const {default:access}=await import('../tools/mindex-edge/device-access.mjs');
  const fixture = {
    worship:['a','b'].map(id=>({service:{id,service_type_id:'fixture',service_date:'2026-01-01'},
      sections:[{id:'s'+id,service_id:id}],elements:[{id:'e'+id,section_id:'s'+id,element_type:'praise'}]})),
    archive:[{id:'a'},{id:'b'}],
    bulletin:[{service_id:'a',updated_at:'2026-01-01',content:{}},{service_id:'b',updated_at:'2026-02-02',content:{}}]
  };
  const API={
    list:async kind=>fixture[kind].map(row=>({id:row.id||row.service_id||row.service.id,revision:1})),
    read:async(kind,id)=>({body:fixture[kind].find(row=>(row.id||row.service_id||row.service.id)===id)}),
    candidates:async ids=>ids.map(import_source_id=>({import_source_id,candidate_level:'element'})),
    catalog:async (name,ids)=>ids.map(id=>({id,title:'demo',hymn_no:1}))
  };
  globalThis.fetch=async req=>{
    assert.equal(req.method,'GET');
    req.headers.set('origin',location.origin);
    return access.fetch(req,{API,APP_ORIGIN:location.origin});
  };
  async function rows(q){
    const result=await q;
    assert.equal(result.error,null,JSON.stringify(result.error));
    return result.data;
  }
  const read=(name,select='*')=>client.from('mindex_'+name).select(select);
  assert.deepEqual((await rows(read('worship_services').order('id').gt('id','a').limit(1))).map(r=>r.id),['b']);
  assert.deepEqual((await rows(read('worship_sections').in('service_id',['a']))).map(r=>r.id),['sa']);
  assert.deepEqual((await rows(read('worship_elements').in('section_id',['sb']))).map(r=>r.id),['eb']);
  assert.equal((await rows(read('worship_elements').in('section_id',['sa']).eq('element_type','praise'))).length,1);
  for(const column of ['input_mode','content_state'])await rows(read('worship_elements',column).limit(1));
  assert.equal((await rows(read('worship_import_candidates').eq('candidate_level','element'))).length,2);
  assert.deepEqual(await rows(read('worship_import_sources').in('id',['a'])),[{id:'a'}]);
  assert.equal((await rows(read('bulletins','service_id,updated_at').order('updated_at',{ascending:false}).limit(1)))[0].service_id,'b');
  const history=await rows(read('bulletins','service_id,content,mindex_worship_services!inner(service_date,service_type_id)')
    .eq('mindex_worship_services.service_type_id','fixture').neq('service_id','a').order('service_id').range(0,199));
  assert.equal(history.length,1);
  assert.equal(history[0].mindex_worship_services.service_date,'2026-01-01');
  assert.equal((await rows(read('songs','id,title,hymn_no').in('id',['song-1'])))[0].title,'demo');
  assert.ok((await read('songs').in('id',['song-1'])).error);
  assert.ok((await read('worship_sections').in('service_id',['a']).eq('bad','b')).error);
  console.log('PASS service entry, typed state, archive, calendar-independent bulletin reads and cursor paging');
}
run().catch(error=>{console.error(String(error),error.message);process.exitCode=1});
