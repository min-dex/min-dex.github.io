// Builds and applies independent packs without reading or editing worship data.
const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { manifestName, mediaName, readMediaManifest, mediaBlobPath } = require("../electron/shared-media-pack");

const sharedMedia = [
  "chromakey-ready-loop-pingpong.mp4",
  "christmas-ready-loop-60496e152d48.mp4",
  "dawn-bgm-5efc56784907.mp3",
  "dawn-free-prayer-9778d2abaf3d.mp3",
  "friday-free-prayer.m4a",
];

function mediaDigest(file) {
  const hash = createHash("sha256");
  const fileDescriptor = fs.openSync(file, "r");
  const buffer = Buffer.alloc(1024 ** 2);
  try {
    let count;
    while ((count = fs.readSync(fileDescriptor, buffer)) > 0) hash.update(buffer.subarray(0, count));
    return hash.digest("hex");
  } finally {
    fs.closeSync(fileDescriptor);
  }
}

function verifyBlob(file, entry) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return Boolean(stat?.isFile() && stat.size === entry.size && mediaDigest(file) === entry.sha256);
}

function buildMediaPack(source, output, version) {
  if (!Number.isSafeInteger(version) || version < 1) throw new Error("Version must be a positive integer");
  fs.mkdirSync(output);
  fs.mkdirSync(path.join(output, "blobs"));
  const entries = sharedMedia.map(name => {
    const sourceFile = path.join(source, name);
    const entry = { name, sha256: mediaDigest(sourceFile), size: fs.statSync(sourceFile).size };
    const blob = mediaBlobPath(output, entry);
    fs.copyFileSync(sourceFile, blob);
    if (!verifyBlob(blob, entry)) throw new Error("Media changed during export: " + name);
    return entry;
  });
  fs.writeFileSync(path.join(output, manifestName), JSON.stringify({ version, entries }, null, 2) + "\n");
  return { version, entries };
}

function applyMediaPack(source, destination, retire = []) {
  fs.mkdirSync(destination, { recursive: true });
  const blobs = path.join(destination, "blobs");
  fs.mkdirSync(blobs, { recursive: true });
  if (!fs.lstatSync(destination).isDirectory() || !fs.lstatSync(blobs).isDirectory()) throw new Error("Unsafe media pack path");
  const lock = path.join(destination, ".update.lock");
  fs.closeSync(fs.openSync(lock, "wx"));
  const currentFile = path.join(destination, manifestName);
  const temporary = currentFile + "." + randomUUID();
  let committed = false;
  const staged = [];
  try {
    const incoming = readMediaManifest(source);
    const current = fs.existsSync(currentFile) ? readMediaManifest(destination) : { version: 0, entries: [] };
    if (incoming.version <= current.version) throw new Error("Media pack version must increase");
    const names = new Map(current.entries.map(entry => [entry.name, entry]));
    const fresh = new Set(incoming.entries.map(entry => entry.name));
    for (const name of retire) {
      if (!mediaName.test(name) || !names.has(name) || fresh.has(name)) throw new Error("Invalid retirement: " + name);
      names.delete(name);
    }
    for (const entry of incoming.entries) {
      if (names.has(entry.name) && names.get(entry.name).sha256 !== entry.sha256) {
        throw new Error("Use a new filename for changed media: " + entry.name);
      }
      names.set(entry.name, entry);
      const targetFile = mediaBlobPath(destination, entry);
      if (verifyBlob(targetFile, entry)) continue;
      const copied = targetFile + "." + randomUUID();
      try {
        fs.copyFileSync(mediaBlobPath(source, entry), copied);
        if (!verifyBlob(copied, entry)) throw new Error("Media checksum mismatch: " + entry.name);
        const isNew = !fs.existsSync(targetFile);
        fs.renameSync(copied, targetFile);
        if (isNew) staged.push(targetFile);
      } finally {
        fs.rmSync(copied, { force: true });
      }
    }
    const entries = [...names.values()];
    const next = { version: incoming.version, entries };
    fs.writeFileSync(temporary, JSON.stringify(next, null, 2) + "\n", { flag: "wx" });
    fs.renameSync(temporary, currentFile);
    committed = true;
    const kept = new Set(entries.map(entry => mediaBlobPath(destination, entry)));
    for (const entry of current.entries) {
      const blob = mediaBlobPath(destination, entry);
      if (!kept.has(blob)) fs.rmSync(blob, { force: true });
    }
    return next;
  } finally {
    if (!committed) for (const blob of staged) fs.rmSync(blob, { force: true });
    fs.rmSync(temporary, { force: true });
    fs.rmSync(lock, { force: true });
  }
}

if (require.main === module) {
  const [command, source, directory, ...options] = process.argv.slice(2);
  if (!source || !directory) throw new Error("Usage: shared_media_pack.cjs build SOURCE OUTPUT VERSION | apply PACK PROFILE [--retire=FILE ...]");
  const result = command === "build" && options.length === 1
    ? buildMediaPack(source, directory, Number(options[0]))
    : command === "apply" && options.every(option => option.startsWith("--retire="))
      ? applyMediaPack(source, path.join(directory, "mindex-packs", "media"), options.map(value => value.slice("--retire=".length)))
      : null;
  if (!result) throw new Error("Invalid media pack command");
  console.log(JSON.stringify({ version: result.version, media: result.entries.length }));
}

module.exports = { sharedMedia, verifyBlob, buildMediaPack, applyMediaPack };
