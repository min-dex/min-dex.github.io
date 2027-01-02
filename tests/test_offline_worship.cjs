const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {fileURLToPath,pathToFileURL} = require("node:url");
const {createOfflineWorship} = require("../electron/offline-worship");

test("reopen one prepared worship offline and preserve it if a refresh fails", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"mindex-offline-worship-"));
  const appRoot = path.join(root,"app.asar");
  const data = path.join(root,"data");
  const id = "b7328048-c74d-4ea0-bfaa-d97fb066ed47";
  const video = "https://tdulobbnppmpiqqxbvqy.supabase.co/storage/v1/object/public/mindex-worship-media/sample.mp4";
  const fixture = {
    id, date:"2026-12-13", title:"어린이부 예배",
    payload:{serviceId:id, slides:[{type:"title-content",title:"곡명"},{type:"video",videoSrc:video,text:video}]},
  };
  let requests=0;
  const prepared=createOfflineWorship(data,appRoot,{fetchAsset:async (url,options)=>{
    assert.equal(url,video.replace("tdulobbnppmpiqqxbvqy.supabase.co","mindex-gateway.mindex-b69.workers.dev"));assert.equal(options.redirect,"error");requests++;
    return new Response("synthetic media bytes",{headers:{"content-type":"video/mp4"}});
  }});
  try {
    await prepared.prepare(fixture);
    assert.equal(requests,1,"Duplicate source URLs share one download");
    assert.equal((await prepared.list())[0].id,id);
    const reopened=createOfflineWorship(data,appRoot,{fetchAsset(){throw Error("offline");}});
    const deck=await reopened.open(id);
    const [title,media]=deck.payload.slides;
    assert.equal(title.title,"곡명");
    assert.match(media.videoSrc,/^\.\/offline-worship\//);
    assert.equal(media.videoSrc,media.text);
    assert.equal(fixture.payload.slides[1].videoSrc,video,"Live source remains unchanged");
    const relative=new URL(media.videoSrc,pathToFileURL(path.join(appRoot,"index.html"))).href;
    const actual=reopened.redirect(relative);
    assert.equal(await fs.readFile(fileURLToPath(actual),"utf8"),"synthetic media bytes");
    await assert.rejects(reopened.prepare(fixture),/offline/);
    assert.deepEqual(await reopened.open(id),deck);
    assert.equal(reopened.redirect(relative.replace("0.mp4","%2Fprivate.mp4")),"");
    await fs.writeFile(fileURLToPath(actual),Buffer.alloc(deck.media[0].size));
    assert.equal(await reopened.open(id),null,"Same-length media corruption detected before output");
    await fs.truncate(fileURLToPath(actual),2);
    assert.equal(await reopened.open(id),null,"Incomplete media invalidates the offline copy");
    const external=structuredClone(fixture);
    external.payload.slides[1].videoSrc="http://localhost/fake.mp4";
    await assert.rejects(prepared.prepare(external),/오프라인/);
    assert.equal(requests,1);
  } finally {
    await fs.rm(root,{recursive:true,force:true});
  }
});

test("Keynote exports use one verified bundle and preserve the previous deck on failure", async t => {
  const engine = await import("../mindex.keynote-html-engine.mjs");
  const {createHash,randomUUID} = require("node:crypto");
  const digest = bytes => createHash("sha256").update(bytes).digest("hex");
  const root = await fs.mkdtemp(path.join(os.tmpdir(),"mindex-keynote-offline-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const id=randomUUID(), sourceSha256="a".repeat(64);
  const base="https://tdulobbnppmpiqqxbvqy.supabase.co/storage/v1/object/public/mindex-worship-media/services/"+id+"/keynote/"+randomUUID()+"/";
  const runtime="assets/player/main.js";
  // Never distribute Apple's runtime in test fixtures. A compatible local installation enables a full round trip.
  const player=await fs.readFile("/Applications/Keynote Creator Studio.app/Contents/Resources/kpfplayer/"+runtime).catch(()=>null);
  const compatible=player && digest(player)===engine.KEYNOTE_HTML_RUNTIME_SHA256;
  const bytes=new Map([[runtime,compatible?player:Buffer.from("invalid")],["assets/header.json",Buffer.from("{}")],
    ["assets/a.jpeg",Buffer.from("preview A")],["assets/b.jpeg",Buffer.from("preview B")],["assets/video.mp4",Buffer.from("0123456789")]]);
  const files=Object.fromEntries([...bytes].map(([name,b])=>[name,{size:b.length,sha256:digest(b)}]));
  files[runtime].sha256=engine.KEYNOTE_HTML_RUNTIME_SHA256;
  const slides=["assets/a.jpeg","assets/b.jpeg"].map((thumbnail,i)=>({thumbnail,sceneStart:i*2,scenes:2}));
  const format="apple-keynote-html-v1";
  const manifest=Buffer.from(JSON.stringify({format,sourceSha256,pages:2,scenes:4,slides,files,runtimeSha256:files[runtime].sha256}));
  bytes.set("manifest.json",manifest);
  const descriptor={format,sourceSha256,pages:2,url:base+"manifest.json",sha256:digest(manifest)};
  const fixture={id,date:"2026-12-13",title:"Keynote",payload:{serviceId:id,slides:slides.map(({thumbnail},page)=>({
    type:"image",keynote:{page},imageSrc:base+thumbnail,asset:{kind:"imported_deck",url:base+thumbnail,keynoteHtml:descriptor,
      original:{format:"key",url:base+"source.key",sha256:sourceSha256,name:"test.key",size:10}}
  }))}};
  const requests=[];
  const store=createOfflineWorship(root,root,{fetchAsset:async url=>{
    const target=base.replace("tdulobbnppmpiqqxbvqy.supabase.co","mindex-gateway.mindex-b69.workers.dev");
    assert.ok(url.startsWith(target));
    const name=url.slice(target.length); requests.push(name);
    assert.ok(bytes.has(name),name);
    return new Response(bytes.get(name));
  }});
  await store.prepare({...fixture,payload:{serviceId:id,slides:[{type:"image",imageSrc:"./local.png"}]}});
  const previous=await store.open(id);
  const broken=structuredClone(fixture);
  broken.payload.slides[0].asset.keynoteHtml.sha256="0".repeat(64);
  await assert.rejects(store.prepare(broken),/Keynote/);
  assert.deepEqual(await store.open(id),previous);
  requests.length=0;
  if (!compatible) {
    await assert.rejects(store.prepare(fixture),/Keynote/);
    assert.deepEqual(await store.open(id),previous);
    t.diagnostic("Invalid player rejected. No matching local Keynote runtime for native playback check.");
    return;
  }
  await store.prepare(fixture);
  assert.equal(requests.length,bytes.size);
  assert.equal(new Set(requests).size,requests.length);
  requests.length=0;
  await store.prepare(fixture);
  assert.deepEqual(requests,[],"Verified export reused without a single request");
  const reopened=createOfflineWorship(root,root,{fetchAsset:async()=>{throw Error("offline");}});
  const deck=await reopened.open(id);
  assert.deepEqual(deck.payload.slides.map(s=>s.keynote.page),[0,1]);
  const first=deck.payload.slides[0],url=first.asset.keynoteHtml.url;
  assert.equal(new URL(url).hostname,"127.0.0.1");
  assert.ok(!JSON.stringify(deck.payload).includes(base));
  assert.equal(await (await fetch(deck.payload.slides[1].imageSrc)).text(),"preview B");
  const restored=await (await fetch(url)).json();
  engine.assertKnownKeynoteHtmlRuntime(engine.validateKeynoteHtmlManifest(restored,first.asset.keynoteHtml));
  const script=await (await fetch(new URL(runtime,url))).arrayBuffer();
  assert.equal(digest(Buffer.from(script)),engine.KEYNOTE_HTML_RUNTIME_SHA256);
  assert.match(engine.patchKeynoteHtmlPlayer(new TextDecoder().decode(script)),/__mindexKeynoteController/);
  const range=await fetch(new URL("assets/video.mp4",url),{headers:{Range:"bytes=2-5"}});
  assert.equal(range.status,206);assert.equal(await range.text(),"2345");
  assert.equal((await fetch(new URL("source.key",url))).status,404);
  assert.equal((await fetch(new URL("assets/a.jpeg",url),{method:"POST"})).status,404);
  bytes.set("assets/a.jpeg",Buffer.from("corrupted"));
  const changed=Buffer.concat([manifest,Buffer.from(" ")]);
  bytes.set("manifest.json",changed);
  descriptor.sha256=digest(changed);
  await assert.rejects(store.prepare(fixture),/Keynote/);
  assert.equal((await reopened.open(id)).generation,deck.generation);
  assert.equal(fixture.payload.slides[0].asset.keynoteHtml.url,base+"manifest.json");
  const cached=Object.values(deck.keynotes)[0].find(e=>e.name==="assets/a.jpeg");
  await fs.truncate(path.join(root,id,deck.generation,cached.file),1);
  assert.equal(await reopened.open(id),null);
});

test("only changed or damaged media need another body",async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"mindex-asset-refresh-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const id="b7328048-c74d-4ea0-bfaa-d97fb066ed47";
  const urls=["a.mp4","b.mp4"].map(name=>"https://min-dex.github.io/assets/"+name);
  const input={id,title:"Test",date:"2026-12-13",payload:{serviceId:id,slides:urls.map(videoSrc=>({videoSrc}))}};
  const bodies=[],tags=['"a"','"b"'];
  const store=createOfflineWorship(root,root,{fetchAsset:async(url,opts)=>{
    const etag=tags[urls.indexOf(url)];
    if (!opts.method) bodies.push(url);
    return new Response(opts.method?null:etag,{headers:{etag,"content-length":"3","content-type":"video/mp4"}});
  }});
  await store.prepare(input);
  assert.equal(bodies.length,2);
  bodies.length=0;
  await store.prepare(input);
  assert.deepEqual(bodies,[]);
  tags[1]='"c"';
  await store.prepare(input);
  assert.deepEqual(bodies,[urls[1]]);
  const deck=await store.open(id);
  await fs.writeFile(path.join(root,id,deck.generation,"0.mp4"),"bad");
  await store.prepare(input);
  assert.deepEqual(bodies,[urls[1],urls[0]]);
});

test("300 slides keep shared audio and video after a partial refresh and cold offline restart", async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),"mindex-300-"));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const id="b7328048-c74d-4ea0-bfaa-d97fb066ed47";
  const base="https://tdulobbnppmpiqqxbvqy.supabase.co/storage/v1/object/public/mindex-worship-media/";
  const slides=Array.from({length:300},(_,i)=>({id:String(i),audioSrc:base+"a.mp3",videoSrc:base+"v.mp4"}));
  let partial=false;
  const store=createOfflineWorship(root,root,{fetchAsset:async url=>new Response(url.slice(-5),{
    status:partial && url.endsWith(".mp4")?206:200,
    headers:{"content-type":url.endsWith(".mp4")?"video/mp4":"audio/mpeg"}
  })});
  const fixture={id,title:"fixture",date:"2026-12-13",payload:{serviceId:id,slides}};
  await store.prepare(fixture);
  partial=true;
  await assert.rejects(store.prepare(fixture),/일부/);
  const fresh=createOfflineWorship(root,root,{fetchAsset(){throw Error("offline")}});
  const deck=await fresh.open(id);
  assert.equal(deck.media.length,2);
  assert.equal(deck.payload.slides.length,300);
  for (const slide of deck.payload.slides) {
    assert.equal(slide.audioSrc,deck.payload.slides[0].audioSrc);
    assert.equal(slide.videoSrc,deck.payload.slides[0].videoSrc);
  }
  for(const src of [deck.payload.slides[299].audioSrc,deck.payload.slides[299].videoSrc]){
    const file=fresh.redirect(new URL(src,pathToFileURL(path.join(root,"index.html"))).href);
    assert.equal(await fs.readFile(fileURLToPath(file),"utf8"),src.endsWith(".mp4")?"v.mp4":"a.mp3");
  }
});

test("rotation keeps the latest three automatic services and never removes manual downloads",async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),"mindex-rotation-"));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const store=createOfflineWorship(root,root);
 const ids=Array.from({length:5},()=>require("node:crypto").randomUUID());
 const write=(id,title,automatic)=>store.prepare({id,title,date:"2026-12-13",automatic,payload:{serviceId:id,slides:[{title}]}});
 await write(ids[0],"manual",false);
 for (const id of ids) {
   await new Promise(resolve=>setTimeout(resolve,5));
   await write(id,"auto",true);
 }
 assert.equal((await store.list()).length,4);
 assert.equal((await store.open(ids[0])).title,"manual");
 assert.equal(await store.open(ids[1]),null);
 for (const id of ids.slice(2)) assert.equal((await store.open(id)).title,"auto");
});
