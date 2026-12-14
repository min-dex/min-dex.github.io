const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { createHash } = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { mediaPackRedirect, mediaBlobPath, readMediaManifest } = require("../electron/shared-media-pack");
const { applyMediaPack, buildMediaPack, sharedMedia } = require("../tools/shared_media_pack.cjs");

function fixture(directory, version, sources, { corrupt = false } = {}) {
  fs.mkdirSync(path.join(directory, "blobs"), { recursive: true });
  const entries = Object.entries(sources).map(([name, value]) => {
    const sha256 = createHash("sha256").update(value).digest("hex");
    const entry = { name, sha256, size: Buffer.byteLength(value) };
    fs.writeFileSync(mediaBlobPath(directory, entry), corrupt ? value.toUpperCase() : value);
    return entry;
  });
  fs.writeFileSync(path.join(directory, "manifest.json"), JSON.stringify({ version, entries }));
  return entries;
}

test("media packs keep original app paths, verify updates and remove only approved managed bytes", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mindex-media-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const destination = path.join(root, "profile");
  const asset = name => pathToFileURL(path.join(root, "app", "assets/presenter", name)).href;
  const v1 = path.join(root, "v1");
  const entries = fixture(v1, 1, { "historic.m4a": "historic", "retired.mp4": "retired", "alias.mp4": "same", "still-used.mp4": "same" });
  applyMediaPack(v1, destination);
  assert.equal(mediaPackRedirect(path.join(root, "app"), [destination])(asset("historic.m4a") + "?v=123"), pathToFileURL(mediaBlobPath(destination, entries[0])).href);

  const v2 = path.join(root, "v2");
  fixture(v2, 2, { "new.mp4": "new" }, { corrupt: true });
  assert.throws(() => applyMediaPack(v2, destination, ["retired.mp4"]), /checksum/);
  assert.equal(readMediaManifest(destination).version, 1);
  assert.ok(fs.existsSync(mediaBlobPath(destination, entries[1])));

  fixture(v2, 2, { "historic.m4a": "different" });
  assert.throws(() => applyMediaPack(v2, destination), /new filename/);
  const unknown = path.join(destination, "blobs", "unmanaged.mp3");
  fs.writeFileSync(unknown, "unmanaged");
  fixture(v2, 2, { "new.mp4": "new" });
  const next = applyMediaPack(v2, destination, ["retired.mp4", "alias.mp4"]);
  assert.deepEqual(next.entries.map(entry => entry.name), ["historic.m4a", "still-used.mp4", "new.mp4"]);
  assert.ok(!fs.existsSync(mediaBlobPath(destination, entries[1])));
  assert.ok(fs.existsSync(mediaBlobPath(destination, entries[2])));
  assert.ok(fs.existsSync(unknown));
  const resolve = mediaPackRedirect(path.join(root, "app"), [destination]);
  assert.ok(resolve(asset("historic.m4a")));
  assert.ok(resolve(asset("new.mp4")));
  assert.equal(resolve(asset("retired.mp4")), undefined);
  assert.equal(resolve(asset("nested/new.mp4")), undefined);
  assert.equal(resolve("https://fixture.invalid/assets/presenter/new.mp4"), undefined);
});

test("export stages only the public shared media allowlist", t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "mindex-media-export-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, "source");
  const output = path.join(root, "pack");
  fs.mkdirSync(source);
  for (const name of [...sharedMedia, "extra.mp4"]) fs.writeFileSync(path.join(source, name), name);
  assert.deepEqual(buildMediaPack(source, output, 1).entries.map(entry => entry.name), sharedMedia);
  assert.equal(fs.readdirSync(path.join(output, "blobs")).length, sharedMedia.length);
  const profile = path.join(root, "profile");
  const [entry] = applyMediaPack(output, profile).entries;
  const bundled = mediaBlobPath(output, entry);
  const installed = mediaBlobPath(profile, entry);
  fs.writeFileSync(installed, "changed");
  assert.equal(fs.readFileSync(bundled, "utf8"), entry.name);
  fs.writeFileSync(bundled, "replaced");
  assert.equal(fs.readFileSync(path.join(source, entry.name), "utf8"), entry.name);
});
