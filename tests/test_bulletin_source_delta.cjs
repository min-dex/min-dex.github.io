const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");
const context = vm.createContext({window: {}, isPresenterOutputRoute: () => true});
context.window.MindexSingleSong = require("../mindex.single-song.js");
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
  assert.deepEqual(calls[0].known,{songRevisions:{}});
  assert.deepEqual(calls[1].known,{...initialTokens,songRevisions:{}});
  const updated = await load("service-a");
  assert.equal(updated.data.monthly.events, "일정");
  assert.equal(updated.data.aggregate, first.data.aggregate);
  assert.equal((await load("service-a")).data.monthly, null);
  await assert.rejects(load("service-a"), /누락/);
  await load("service-a",{rosterMonth:"2027-01"});
  assert.deepEqual(calls[5].known,{songRevisions:{}});
  assert.equal(calls[5].roster_month,"2027-01");
  await assert.rejects(load("service-a",{rosterMonth:"2027-01"}), /확인하지 못했습니다/);

  const hits=[];
  const switchService=createSourceLoader({rpc:async(_,args)=>{
    hits.push(!!args.known.aggregate);
    const aggregate={...values.aggregate,service:{...values.aggregate.service,id:args.service_id}};
    return {data:{tokens:initialTokens,changed:args.known.aggregate?{}:{...values,aggregate}}};
  }},async(id,_,data)=>assert.equal(data.aggregate.service.id,id));
  for(const id of ['a','b','c','a','d','b']) await switchService(id);
  assert.deepEqual(hits,[false,false,false,true,false,false],'revalidate the last three service/month combinations');
  let probes = 0, fallbacks = 0;
  const legacy = createSourceLoader({rpc:async()=>{probes++;return {error:{
    code:"PGRST202",message:"Could not find the function public.get_bulletin_source_delta_v1",
  }};}}, async (_,__,delta)=>{fallbacks++;assert.equal(delta,undefined);});
  await legacy("service-a");
  await legacy("service-a");
  assert.equal(probes,1);
  assert.equal(fallbacks,2);
}

async function linkedSongDelta() {
  const alias = "ccm-999";
  const songs = Array.from({length:7},(_,i)=>({id:`ccm-10${i}`,revision:1,
    metadata:{title:`Song ${i}`,hymn_no:i===0?18:null},content:{forms:[{lyrics:"Synthetic lyric"}]},
    previousIds:i===0?[alias]:[],
  }));
  const revised = {...songs[2],revision:2,metadata:{title:"New title"}};
  const linked = songs.map((s,i)=>({praise_record_id:i===0?alias:s.id}));
  const aggregate = {...values.aggregate,elements:linked};
  const revisions = songs.map(s=>[s.id,s.id===revised.id?2:1]);
  const tokens = {...initialTokens,songs:"v2"};
  const calls = [];
  const replies = [
    {tokens:initialTokens,changed:{...values,aggregate,songs:{native:songs,legacy:[]}}},
    {tokens,changed:{songs:{native:[],revisions,legacy:[]}}},
    {tokens,changed:{songs:{native:[revised],revisions,legacy:[]}}},
    {tokens,changed:{}},
    {tokens:{...tokens,aggregate:"v2",songs:"v3"},changed:{
      aggregate:{...aggregate,elements:linked.slice(1)},
      songs:{native:[],revisions:revisions.slice(1),legacy:[]},
    }},
    {tokens:{...tokens,aggregate:"v2",songs:"v4"},changed:{songs:{native:[revised,revised],revisions,legacy:[]}}},
    {tokens:{...tokens,aggregate:"v3",songs:"v3"},changed:{
      aggregate:{...aggregate,revision:"3",elements:linked.slice(1).map(item=>({...item}))},
    }},
    {tokens:{...tokens,aggregate:"v3",songs:"v4"},changed:{songs:{native:[{...revised,revision:3,content:null}],
      revisions:revisions.slice(1).map(entry=>entry[0]===revised.id?[revised.id,3]:entry),legacy:[]}}},
  ];
  const load = createSourceLoader({async rpc(_,args){calls.push(json(args.known));return {data:replies.shift()};}},
    async (_,__,source)=>source.songs);
  const first = await load("service-a");
  assert.equal(first.length,7);
  assert.deepEqual(json(first[0]),{id:alias,title:"Song 0",hymn_no:18});
  await assert.rejects(load("service-a"),/리비전 응답/);
  const updated = await load("service-a");
  assert.deepEqual(calls[1],calls[2]);
  assert.equal(calls[2].songRevisions[revised.id],1);
  assert.equal(updated[2].title,"New title");
  assert.equal(updated[6].title,"Song 6");
  assert.equal(await load("service-a"),updated);
  assert.equal(calls[3].songRevisions[revised.id],2);
  const removed = await load("service-a");
  assert.equal(removed.length,6);
  await assert.rejects(load("service-a"),/리비전 응답/);
  assert(!Object.hasOwn(calls[5].songRevisions,songs[0].id));
  assert.equal(await load("service-a"),removed);
  await assert.rejects(load("service-a"),/INVALID_SINGLE_SONG_RECORD/);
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

async function editorRead(){
  context.window.MINDEX_BACKEND="local-d1";
  let reads=0;
  const load=createSourceLoader({rpc:async name=>{
    if(name==="get_bulletin_editor_v1")return {data:{row:{service_id:"service-a"},dependencies:"a"}};
    assert.equal(name,"get_bulletin_source_delta_v1");
    reads++;
    return {data:{tokens:initialTokens,changed:values,dependencies:"a"}};
  }},async (_,settings,data)=>({data,settings}));
  delete context.window.MINDEX_BACKEND;
  await load("service-a");
  const editor=await load.readEditor("service-a");
  const fresh=await load("service-a",{custom:true},editor);
  assert.equal(fresh.settings.custom,true);
  assert.equal(reads,1);
  await load("service-a",{eventsMonth:"2027-01"},editor);
  assert.equal(reads,2);
  await load("service-a",{},{...editor,dependencies:"b"});
  assert.equal(reads,3);
}

Promise.all([sourceLoader(),linkedSongDelta(),serviceList(),editorRead()]).then(()=>console.log("PASS bulletin source and per-song deltas, legacy fallback and stable list cursor"),error=>{
  console.error(error);
  process.exitCode=1;
});
