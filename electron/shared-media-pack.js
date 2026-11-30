const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const manifestName = "manifest.json";
const mediaName = /^[\w-]+\.(mp3|m4a|mp4)$/;
const digestPattern = /^[a-f0-9]{64}$/;

function readMediaManifest(directory) {
  const file = path.join(directory, manifestName);
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > 65536) throw new Error("Invalid media pack manifest");
  const { version, entries } = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!Number.isSafeInteger(version) || version < 1 || !Array.isArray(entries) || entries.length > 256) {
    throw new Error("Invalid media pack version or entries");
  }
  const names = new Set();
  for (const { name, sha256, size } of entries) {
    if (typeof name !== "string" || !mediaName.test(name) || names.has(name)
      || typeof sha256 !== "string" || !digestPattern.test(sha256)
      || !Number.isSafeInteger(size) || size < 1 || size > 1024 ** 3) throw new Error("Invalid media entry");
    names.add(name);
  }
  return { version, entries };
}

function mediaBlobPath(directory, { name, sha256 }) {
  return path.join(directory, "blobs", sha256 + path.extname(name));
}

function mediaPackRedirect(appRoot, directories) {
  const assetRoot = pathToFileURL(path.join(appRoot, "assets", "presenter") + path.sep).href;
  const media = new Map();
  for (const directory of directories) {
    try {
      if (fs.realpathSync(directory) !== path.join(fs.realpathSync(path.dirname(directory)), path.basename(directory))) continue;
      if (fs.realpathSync(path.join(directory, "blobs")) !== path.join(fs.realpathSync(directory), "blobs")) continue;
      for (const entry of readMediaManifest(directory).entries) {
        const file = mediaBlobPath(directory, entry);
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });
        if (stat?.isFile() && stat.size === entry.size && !media.has(entry.name)) media.set(entry.name, pathToFileURL(file).href);
      }
    } catch {
      // Keep the original asset URL if a pack is unavailable.
    }
  }
  return url => url.startsWith(assetRoot) ? media.get(url.slice(assetRoot.length).split(/[?#]/)[0]) : undefined;
}

module.exports = { manifestName, mediaName, readMediaManifest, mediaBlobPath, mediaPackRedirect };
