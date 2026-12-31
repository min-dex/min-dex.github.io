const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = ["app.js", "mindex.presenter-media-state.js", "mindex.presenter.js"]
  .map(file => fs.readFileSync(path.join(__dirname, "..", file), "utf8")).join("\n");
const lifetime = source.match(/const PRESENTER_MEDIA_CACHE_CONTROL = "(\d+)";/);
assert.ok(lifetime, "shared upload cache lifetime exists");
assert.equal(Number(lifetime[1]), 30 * 24 * 60 * 60);
const uploads = [...source.matchAll(/\.upload\(path, (?:file|await preparePresenterUpload\((?:selectedFile|file)\)), \{([^}]+)\}\)/g)];
assert.equal(uploads.length, 4, "reference media, audio, praise video and server background upload paths covered");
// Server backgrounds (2026-10-19) never overwrite: each upload gets a fresh UUID folder.
assert.match(source, /const path = `backgrounds\/\$\{crypto\.randomUUID\(\)\}\//);
for (const [, options] of uploads) {
  assert.match(options, /cacheControl: PRESENTER_MEDIA_CACHE_CONTROL/);
  assert.match(options, /upsert: false/);
}

const uploadPath = source.match(/function presenterReferenceMediaUploadPath\([^]*?\n\}/);
assert.ok(uploadPath);
let now = 1000;
const context = vm.createContext({ Date: { now: () => now } });
vm.runInContext(uploadPath[0], context);
const first = context.presenterReferenceMediaUploadPath("service", { id: "item" }, { name: "photo.png" });
now += 1;
const replacement = context.presenterReferenceMediaUploadPath("service", { id: "item" }, { name: "photo.png" });
assert.notEqual(first, replacement, "replacement gets a fresh URL");
assert.equal(first, "services/service/item/1000-photo.png");
console.log("PASS media cache lifetime and non-overwriting upload paths");

let conversions = 0;
context.window = { MINDEX_BACKEND: "d1", mindexElectron: { prepareVideoUpload() { conversions++; } } };
vm.runInContext(source.match(/async function preparePresenterUpload\([^]*?\n\}/)[0], context);
const original = { type: "video/mp4", name: "countdown.mp4", size: 424000000 };
(async () => {
  assert.equal(await context.preparePresenterUpload(original), original);
  assert.equal(conversions, 0);
  await context.preparePresenterUpload({ ...original, size: 50 * 1024 * 1024 });
  assert.equal(conversions, 1);
})().catch(error => { console.error(error); process.exitCode = 1; });
