// MINDEX-D2. Only the parent process chooses paths. Never unpack or execute patch data.
const fs = process.versions.electron ? require('original-fs') : require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createGunzip } = require('node:zlib');
const { Worker, isMainThread, workerData } = require('node:worker_threads');
const { pipeline } = require('node:stream/promises');
const limit = 1024 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function resourceMap(resources) {
  const files = [path.join(resources, 'app.asar')];
  const dir = path.join(resources, 'shared-media-pack', 'blobs');
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (/^[0-9a-f]{64}\.(mp3|mp4|m4a)$/.test(name)) files.push(path.join(dir, name));
    }
  }
  const refs = new Map();
  for (const file of files) {
    if (!fs.lstatSync(file).isFile() ||
        path.relative(fs.realpathSync(resources), fs.realpathSync(file)) !== path.relative(resources, file)) {
      throw Error('Unexpected base path');
    }
    // Never interpret a patch field as a path. Only map known installed names.
    refs.set(hash(path.basename(file)), file);
  }
  return refs;
}

async function* records(input, refs, size, sha256) {
  const digest = createHash('sha256');
  let pending = Buffer.alloc(0), total = 0, header = false, ended = false;
  const fd = new Map();
  try {
    for await (const chunk of input) {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      if (!header) {
        if (pending.length < 9) continue;
        if (!pending.subarray(0, 9).equals(Buffer.from('MINDEX-D2'))) throw Error('Invalid header');
        header = true;
        pending = pending.subarray(9);
      }
      while (pending.length) {
        if (ended) throw Error('Unexpected trailing bytes');
        const tag = pending[0];
        if (tag === 69) {
          ended = true;
          pending = pending.subarray(1);
          continue;
        }
        let bytes;
        if (tag === 82) {
          if (pending.length < 77) break;
          const file = refs.get(pending.toString('hex', 1, 33));
          const offset = Number(pending.readBigUInt64BE(33));
          const length = pending.readUInt32BE(41);
          if (!file || !length || length > limit || !Number.isSafeInteger(offset + length)) {
            throw Error('Invalid reference');
          }
          if (!fd.has(file)) fd.set(file, fs.openSync(file, 'r'));
          bytes = Buffer.allocUnsafe(length);
          if (fs.readSync(fd.get(file), bytes, 0, length, offset) !== length ||
              hash(bytes) !== pending.toString('hex', 45, 77)) throw Error('Changed base');
          pending = pending.subarray(77);
        } else if (tag === 76) {
          if (pending.length < 5) break;
          const length = pending.readUInt32BE(1);
          if (!length || length > limit) throw Error('Invalid block length');
          if (pending.length < 5 + length) break;
          bytes = pending.subarray(5, 5 + length);
          pending = pending.subarray(5 + length);
        } else throw Error('Invalid record');
        total += bytes.length;
        if (total > size) throw Error('Output too large');
        digest.update(bytes);
        yield bytes;
      }
    }
    if (!ended || total !== size || digest.digest('hex') !== sha256) throw Error('Installer mismatch');
  } finally { for (const file of fd.values()) fs.closeSync(file); }
}

async function reconstruct({ resources, patch, target, size, sha256 }) {
  const refs = resourceMap(resources);
  await pipeline(fs.createReadStream(patch), createGunzip({ chunkSize: 128 * 1024 }),
    input => records(input, refs, size, sha256), fs.createWriteStream(target, { flags: 'wx', mode: 0o600 }));
}

function runWorker(data, allowed) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(__filename, { workerData: data });
    const timer = setInterval(() => { if (!allowed()) worker.terminate(); }, 200);
    worker.once('error', reject);
    worker.once('exit', code => {
      clearInterval(timer);
      if (code || !allowed()) reject(Error('Reconstruction stopped'));
      else resolve();
    });
  });
}

if (!isMainThread && workerData?.mindexDelta === true) {
  reconstruct(workerData).catch(error => { throw error; });
}

function withDelta(download, resources, temp, allowed, statfs = fs.promises.statfs) {
  const { verifyInstaller, discardInstaller } = require('./internal-installer');
  const io = fs.promises;
  return async (asset, progress) => {
    async function checkSpace() {
      const space = await statfs(temp).catch(() => null);
      if (!space) return false;
      const free = space.bavail * space.bsize;
      if (free < asset.size + 256 * limit) {
        throw Object.assign(Error('Not enough disk space'), { code: 'ENOSPC' });
      }
      return free >= asset.size + (asset.delta?.size || 0) + 256 * limit;
    }
    const canStage = await checkSpace();
    if (!allowed()) throw Error('Busy');
    if (!asset.delta || !canStage) return download(asset, progress);
    let patch, folder;
    try {
      patch = await download(asset.delta, p => progress(Math.floor(p * .8)));
      await verifyInstaller(patch, asset.delta);
      if (!allowed()) throw Error('Busy');
      folder = await io.mkdtemp(path.join(temp, 'mindex-update-'));
      const { name, size, sha256 } = asset;
      const target = path.join(folder, name);
      await runWorker({ resources, patch, target, size, sha256, mindexDelta: true }, allowed);
      progress(95);
      await io.writeFile(path.join(folder, 'receipt.json'), JSON.stringify({ name, size, sha256 }), { flag: 'wx' });
      return target;
    } catch (error) {
      if (folder) await io.rm(folder, { recursive: true, force: true });
      if (!allowed()) throw error;
    } finally { if (patch) await discardInstaller(patch); }
    await checkSpace();
    if (!allowed()) throw Error('Busy');
    progress(0);
    return download(asset, progress);
  };
}

module.exports = { withDelta, reconstruct };
