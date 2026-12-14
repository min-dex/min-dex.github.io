// MINDEX-D1. Only the parent process chooses paths. Never unpack or execute patch data.
const fs = process.versions.electron ? require('original-fs') : require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { createGunzip } = require('node:zlib');
const { Worker, isMainThread, workerData } = require('node:worker_threads');
const { pipeline } = require('node:stream/promises');
const limit = 1024 * 1024;
const marker = Buffer.from([0x37, 0x83]);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function index(resources) {
  const files = [path.join(resources, 'app.asar')];
  const dir = path.join(resources, 'shared-media-pack', 'blobs');
  if (fs.existsSync(dir)) {
    for (const name of fs.readdirSync(dir)) {
      if (/^[0-9a-f]{64}\.(mp3|mp4|m4a)$/.test(name)) files.push(path.join(dir, name));
    }
  }
  const refs = new Map();
  const buf = Buffer.allocUnsafe(2 * limit);
  for (const file of files) {
    if (!fs.lstatSync(file).isFile() ||
        path.relative(fs.realpathSync(resources), fs.realpathSync(file)) !== path.relative(resources, file)) {
      throw Error('Unexpected base path');
    }
    const fd = fs.openSync(file, 'r');
    try {
      let count = 0, offset = 0;
      for (;;) {
        const n = fs.readSync(fd, buf, count, limit, null);
        count += n;
        let pos = 0;
        while (count - pos >= limit || (!n && pos < count)) {
          const part = buf.subarray(pos, Math.min(pos + limit, count));
          const boundary = part.indexOf(marker, 8192);
          const length = boundary < 0 ? part.length : boundary + marker.length;
          refs.set(hash(part.subarray(0, length)), { file, offset, length });
          offset += length;
          pos += length;
        }
        if (!n) break;
        buf.copy(buf, 0, pos, count);
        count -= pos;
      }
    } finally { fs.closeSync(fd); }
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
        if (!pending.subarray(0, 9).equals(Buffer.from('MINDEX-D1'))) throw Error('Invalid header');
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
          if (pending.length < 33) break;
          const key = pending.toString('hex', 1, 33);
          const ref = refs.get(key);
          if (!ref) throw Error('Base block missing');
          if (!fd.has(ref.file)) fd.set(ref.file, fs.openSync(ref.file, 'r'));
          bytes = Buffer.allocUnsafe(ref.length);
          if (fs.readSync(fd.get(ref.file), bytes, 0, ref.length, ref.offset) !== ref.length ||
              hash(bytes) !== key) throw Error('Changed base');
          pending = pending.subarray(33);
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
  const refs = index(resources);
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
