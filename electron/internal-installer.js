const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const execFile = require('node:util').promisify(require('node:child_process').execFile);

const assetOrigins = new Set([
  'https://release-assets.githubusercontent.com',
  'https://objects.githubusercontent.com',
]);

function isAssetUrl(url, source) {
  if (url === source) return true;
  try {
    const parsed = new URL(url);
    return !parsed.username && !parsed.password && assetOrigins.has(parsed.origin);
  } catch { return false; }
}

// Keep the transfer isolated from the main window and its browser session.
function createInstallerDownloader(session, tempPath) {
  let transfer = null;
  session.webRequest.onBeforeRequest(({url}, done) => {
    done({cancel: !transfer || !isAssetUrl(url, transfer.asset.url)});
  });
  session.on('will-download', (event, item) => {
    const request = transfer;
    const urls = item.getURLChain();
    if (!request || request.item || urls[0] !== request.asset.url ||
        urls.some(url => !isAssetUrl(url, request.asset.url))) {
      event.preventDefault();
      return;
    }
    const {asset, file, progress, finish} = request;
    if (item.getTotalBytes() > 0 && item.getTotalBytes() !== asset.size) {
      event.preventDefault();
      finish(Error('Unexpected installer size'));
      return;
    }
    request.item = item;
    item.setSavePath(file);
    item.on('updated', (_event, state) => {
      const bytes = item.getReceivedBytes();
      if (state === 'interrupted' || bytes > asset.size) item.cancel();
      else progress(Math.min(99, Math.floor(bytes * 100 / asset.size)));
    });
    item.once('done', (_event, state) => {
      finish(state === 'completed' ? null : Error('Installer download interrupted'));
    });
  });

  return async function downloadInstaller(asset, progress) {
    const directory = await fs.promises.mkdtemp(path.join(tempPath, 'mindex-update-'));
    const file = path.join(directory, asset.name);
    try {
      await new Promise((resolve, reject) => {
        const finish = error => {
          if (transfer !== request) return;
          clearTimeout(timeout);
          transfer = null;
          if (error) reject(error);
          else resolve();
        };
        const request = {asset, file, progress, finish};
        transfer = request;
        const timeout = setTimeout(() => {
          request.item?.cancel();
          finish(Error('Installer download timed out'));
        }, 30 * 60 * 1000);
        try { session.downloadURL(asset.url, {headers:{Accept:'application/octet-stream'}}); }
        catch (error) { finish(error); }
      });
      await fs.promises.writeFile(path.join(directory, 'receipt.json'),
        JSON.stringify({name: asset.name, size: asset.size, sha256: asset.sha256}), {flag:'wx'});
      return file;
    } catch (error) {
      await fs.promises.rm(directory, {recursive: true, force: true}).catch(() => {});
      throw error;
    }
  };
}

async function verifyInstaller(file, asset, allowed) {
  const info = await fs.promises.lstat(file);
  if (!info.isFile() || info.size !== asset.size) throw Error('Installer size mismatch');
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file, {highWaterMark: 1024 * 1024})) {
    if (allowed && !allowed()) throw Error('Busy');
    hash.update(chunk);
  }
  if (hash.digest('hex') !== asset.sha256) throw Error('Installer digest mismatch');
}

async function markInstaller(file) {
  if (process.platform === 'darwin') {
    const attribute = 'com.apple.quarantine';
    try {
      await execFile('/usr/bin/xattr', ['-p', attribute, file]);
      return;
    } catch { /* The desktop download may have no quarantine attribute. */ }
    const timestamp = Math.floor(Date.now() / 1000).toString(16);
    await execFile('/usr/bin/xattr', ['-w', attribute, '0081;'+timestamp+';Mindex;', file]);
  } else if (process.platform === 'win32') {
    const zone = file+':Zone.Identifier';
    const existing = await fs.promises.readFile(zone, 'utf8').catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return '';
    });
    if (!/^ZoneId=[34]\s*$/m.test(existing)) {
      await fs.promises.writeFile(zone, '[ZoneTransfer]\r\nZoneId=3\r\n');
    }
  }
}

function discardInstaller(file) {
  return fs.promises.rm(path.dirname(file), {recursive: true, force: true}).catch(() => {});
}

async function* stagedInstallers(temp) {
  const io = fs.promises;
  const entries = await io.readdir(temp, {withFileTypes:true}).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^mindex-update-[a-zA-Z0-9]{6}$/.test(entry.name)) continue;
    try {
      const dir = path.join(temp, entry.name);
      const marker = path.join(dir,'receipt.json');
      const info = await io.lstat(marker);
      if (!info.isFile() || info.size > 512) continue;
      const asset = JSON.parse(await io.readFile(marker,'utf8'));
      if (typeof asset?.name === 'string' && path.basename(asset.name) === asset.name) {
        yield {dir, marker, asset};
      }
    } catch { /* Ignore unrelated, unreadable and incomplete downloads. */ }
  }
}

// A receipt is only a hint. Authenticate bytes against the new release lookup.
async function reusableInstaller(temp, expected, allowed) {
  for await (const {dir, asset} of stagedInstallers(temp)) {
    if (!allowed()) break;
    if (asset.name !== expected.name || asset.size !== expected.size || asset.sha256 !== expected.sha256) continue;
    const file = path.join(dir, expected.name);
    try {
      await verifyInstaller(file, expected, allowed);
      return file;
    } catch { /* Never repair or recursively delete a pre-existing directory. */ }
  }
  return null;
}

// Only our own completed, verified downloads. Never recursively delete temp entries.
async function pruneInstallers(temp, installed, platform, arch, allowed = () => true) {
  const {compare} = require('./internal-updater');
  const target = platform === 'win32' && arch === 'x64' ? 'win-x64.exe'
    : platform === 'darwin' && ['x64','arm64'].includes(arch) ? 'mac-' + arch + '.dmg' : null;
  if (!target) return 0;
  const io = fs.promises;
  let removed = 0;
  for await (const {dir, marker, asset} of stagedInstallers(temp)) {
    try {
      const version = /^Mindex-(\d+\.\d+\.\d+)-/.exec(asset.name)?.[1];
      if (!version || compare(version,installed)>0) continue;
      const name = 'Mindex-'+version+'-'+target;
      const suffix = asset.name.slice(name.length);
      if (asset.name !== name && !(asset.name.startsWith(name) && /^\.from-\d+\.\d+\.\d+\.delta$/.test(suffix))) continue;
      const file = path.join(dir,asset.name);
      if (!allowed()) break;
      await verifyInstaller(file,asset,allowed);
      if (!allowed()) break;
      await io.unlink(file);
      removed += asset.size;
      await io.unlink(marker);
      await io.rmdir(dir);
    } catch { /* Leave unrecognized, modified or locked files alone. */ }
  }
  return removed;
}

module.exports = { reusableInstaller, pruneInstallers, createInstallerDownloader, verifyInstaller, markInstaller, discardInstaller };
