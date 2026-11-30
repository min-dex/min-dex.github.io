// Local companion build. Keep corpus files outside the public source repository.
const path = require("node:path");
const fs = require("node:fs");
const { build } = require("./package.json");

const input = process.env.MINDEX_SCRIPTURE_PACK_DIR;
if (!input || !fs.statSync(input).isDirectory()) throw new Error("Set MINDEX_SCRIPTURE_PACK_DIR to the prepared scripture pack directory");
const directory = fs.realpathSync(input);
const relative = path.relative(__dirname, directory);
if (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep)) {
  throw new Error("Scripture packs must stay outside the source repository");
}

module.exports = {
  ...build,
  publish: null,
  directories: { ...build.directories, output: "dist/scripture-pack" },
  extraResources: [...build.extraResources, { from: directory, to: "scripture-packs", filter: ["*.mindex-bible.json"] }],
};
