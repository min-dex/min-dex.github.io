// Local packaging variant. Desktop release jobs continue using package.json.
const fs = require("node:fs");
const path = require("node:path");
const { build } = require("./package.json");
const { readMediaManifest, mediaBlobPath } = require("./electron/shared-media-pack");
const { sharedMedia, verifyBlob } = require("./tools/shared_media_pack.cjs");

const input = process.env.MINDEX_SHARED_MEDIA_PACK_DIR;
if (!input) throw new Error("Set MINDEX_SHARED_MEDIA_PACK_DIR to a prepared pack");
const directory = fs.realpathSync(input);
const relative = path.relative(__dirname, directory);
if (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep)) {
  throw new Error("Set MINDEX_SHARED_MEDIA_PACK_DIR to a pack outside the repository");
}

const { entries } = readMediaManifest(directory);
for (const name of sharedMedia) {
  const entry = entries.find(item => item.name === name);
  if (!entry || !verifyBlob(mediaBlobPath(directory, entry), entry)
    || !verifyBlob(path.join(__dirname, "assets/presenter", name), entry)) {
    throw new Error("Media pack missing the current source asset: " + name);
  }
}

const embed = process.env.MINDEX_EMBED_SHARED_MEDIA_PACK === "1";
module.exports = {
  ...build,
  publish: null,
  extraMetadata: { mindexLocalMediaPackBuild: true },
  directories: { ...build.directories, output: "dist/media-pack" },
  files: [...build.files, ...sharedMedia.map(name => "!assets/presenter/" + name)],
  extraResources: [...build.extraResources.filter(resource => resource.to !== "shared-media-pack"), ...(embed ? [
    { from: directory, to: "shared-media-pack", filter: ["manifest.json", "blobs/*"] },
  ] : [])],
};
