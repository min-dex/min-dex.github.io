// Builds and applies independent packs without reading or editing worship data.
const fs = require("node:fs");
const path = require("node:path");
const { manifestName, mediaBlobPath } = require("../electron/shared-media-pack");

const { mediaDigest, verifyBlob, applyMediaPack } = require("../electron/shared-media-update");

const sharedMedia = [
  "chromakey-ready-loop-pingpong.mp4",
  "christmas-ready-loop-60496e152d48.mp4",
  "dawn-bgm-5efc56784907.mp3",
  "dawn-free-prayer-9778d2abaf3d.mp3",
  "friday-free-prayer.m4a",
];

function buildMediaPack(source, output, version) {
  if (!Number.isSafeInteger(version) || version < 1) throw new Error("Version must be a positive integer");
  fs.mkdirSync(output);
  fs.mkdirSync(path.join(output, "blobs"));
  const entries = sharedMedia.map(name => {
    const sourceFile = path.join(source, name);
    const entry = { name, sha256: mediaDigest(sourceFile), size: fs.statSync(sourceFile).size };
    const blob = mediaBlobPath(output, entry);
    fs.copyFileSync(sourceFile, blob, fs.constants.COPYFILE_FICLONE);
    if (!verifyBlob(blob, entry)) throw new Error("Media changed during export: " + name);
    return entry;
  });
  fs.writeFileSync(path.join(output, manifestName), JSON.stringify({ version, entries }, null, 2) + "\n");
  return { version, entries };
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
