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
    assert.equal(url,video);assert.equal(options.redirect,"error");requests++;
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
