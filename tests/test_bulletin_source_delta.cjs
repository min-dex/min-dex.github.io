const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const context = vm.createContext({window: {}, isPresenterOutputRoute: () => true});
vm.runInContext(read("mindex.bulletin.js"), context);
vm.runInContext(read("mindex.service-list-live.js"), context);
const {createSourceLoader} = context.window.MindexBulletin;
const keys = ["aggregate", "songs", "scriptures", "calendar", "services", "history", "monthly"];
const values = {
  aggregate: {service: {id:"service-a",service_date:"2026-12-06"},revision:"1",sections:[],elements:[]},
  songs: {native:[],legacy:[]}, scriptures:[], calendar:[], services:[], history:[], monthly:null,
};
const initialTokens = Object.fromEntries(keys.map(key=>[key,"v1"]));
const json = value => JSON.parse(JSON.stringify(value));

async function sourceLoader() {
  const calls = [];
  const responses = [
    {data:{tokens:initialTokens,changed:values}},
    {data:{tokens:initialTokens,changed:{}}},
    {data:{tokens:{...initialTokens,monthly:"v2"},changed:{monthly:{month:"2026-12",events:"일정",revision:2}}}},
    {data:{tokens:{...initialTokens,monthly:"v3"},changed:{monthly:null}}},
    {data:{tokens:{...initialTokens,calendar:"v2"},changed:{}}},
    {data:{tokens:initialTokens,changed:values}},
    {data:null},
  ];
  const client = {rpc:async (name,args)=>{
    assert.equal(name,"get_bulletin_source_delta_v1");
    calls.push(json(args));
    return responses.shift();
  }};
  const load = createSourceLoader(client, async (_,settings,data) => ({data,settings}));
  const first = await load("service-a");
  assert.deepEqual(json((await load("service-a")).data), json(first.data));
  assert.deepEqual(calls[0].known,{});
  assert.deepEqual(calls[1].known,initialTokens);
  const updated = await load("service-a");
  assert.equal(updated.data.monthly.events, "일정");
  assert.equal(updated.data.aggregate, first.data.aggregate);
  assert.equal((await load("service-a")).data.monthly, null);
  await assert.rejects(load("service-a"), /누락/);
  await load("service-a",{rosterMonth:"2027-01"});
  assert.deepEqual(calls[5].known,{});
  assert.equal(calls[5].roster_month,"2027-01");
  await assert.rejects(load("service-a",{rosterMonth:"2027-01"}), /확인하지 못했습니다/);

  let probes = 0, fallbacks = 0;
  const legacy = createSourceLoader({rpc:async()=>{probes++;return {error:{
    code:"PGRST202",message:"Could not find the function public.get_bulletin_source_delta_v1",
  }};}}, async (_,__,delta)=>{fallbacks++;assert.equal(delta,undefined);});
  await legacy("service-a");
  await legacy("service-a");
  assert.equal(probes,1);
  assert.equal(fallbacks,2);
}

async function serviceList() {
  const ids = ["A","B","C","D"];
  const cursors = [];
  const build = () => {
    let cursor = "", limit;
    return {
      order(name) {assert.equal(name,"id");return this;},
      limit(count) {limit=count;return this;},
      gt(name,id) {assert.equal(name,"id");cursor=id;return this;},
      then(resolve) {
        if (cursors.length===1) ids.shift(); // A is deleted after the first page.
        cursors.push(cursor);
        resolve({data:ids.filter(id=>id>cursor).slice(0,limit).map(id=>({id}))});
      },
    };
  };
  const results = await context.readWorshipListRowsById(build,2);
  assert.deepEqual(Array.from(results,row=>row.id),["A","B","C","D"]);
  assert.deepEqual(cursors,["","B","D"]);
  await assert.rejects(context.readWorshipListRowsById(()=>({
    order(){return this;},limit(){return this;},
    then(resolve){resolve({data:[{id:"A"},{id:"A"}]});},
  }),2), /Invalid service list cursor/);
}

Promise.all([sourceLoader(),serviceList()]).then(()=>console.log("PASS bulletin source deltas, legacy fallback and stable list cursor"),error=>{
  console.error(error);
  process.exitCode=1;
});
