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
}
run().catch(error=>{console.error(String(error),error.message);process.exitCode=1});
