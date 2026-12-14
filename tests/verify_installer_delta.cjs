// CI only. Check the actual desktop decoder before keeping a transport patch.
const { reconstruct } = require('../electron/installer-delta');
const { verifyInstaller } = require('../electron/internal-installer');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const [resources, patch, count, sha256] = process.argv.slice(2);
  const size = Number(count);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mindex-delta-proof-'));
  try {
    const target = path.join(dir, 'restored.bin');
    await reconstruct({resources, patch, target, size, sha256});
    await verifyInstaller(target, {size, sha256});
  } finally {
    await fs.rm(dir, {recursive:true, force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
