const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { spawnSync } = require('node:child_process');
const { finished } = require('node:stream/promises');
function location(name) {
  const store = path.resolve('node_modules/.pnpm');
  const dir = fs.readdirSync(store).find(d => d.startsWith(name.replace('/', '+') + '@'));
  assert.ok(dir, name + ' must be installed');
  return path.join(store, dir, 'node_modules', name);
}
const from = name => createRequire(location(name) + '/package.json');
const legacy = from('@electron/asar')('minimatch');
test('only the pinned official patched engine performs matching', () => {
  const req = createRequire(from('@electron/asar').resolve('minimatch'));
  assert.equal(req('minimatch/package.json').version, '11.0.25');
  assert.equal(typeof req('minimatch').Minimatch.prototype.mergeRows, 'function');
  assert.equal(typeof legacy, 'function');
  assert.equal(typeof legacy.Minimatch.prototype.mergeRows, 'function');
  const mm = new legacy.Minimatch('{a*,b*}');
  assert.equal(mm.set.length, mm.globSet.length);
  assert.equal(legacy('a.js', '*.js'), true);
  assert.equal(legacy('.a.js', '*.js'), false);
  assert.equal(legacy('.a.js', '*.js', { dot: true }), true);
  assert.equal(legacy('A.JS', '*.js', { nocase: true }), true);
  assert.equal(legacy('a/b.png', '**/*.{png,jpg}'), true);
  assert.equal(legacy('a/b.png', '*.png', { matchBase: true }), true);
  assert.equal(legacy('C:/a/b.js', 'C:/**/*.js'), true);
  assert.equal(typeof mm.makeRe, 'undefined'); // Unsupported, never silently emulated.
});
test('packaging glob bridge preserves dot files, braces, nonull, ignores and callbacks', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mindex-glob-'));
  try {
    const asarRequire = from('@electron/asar');
    const glob = asarRequire('glob');
    const bridge = createRequire(asarRequire.resolve('glob'));
    assert.equal(bridge('glob/package.json').version, '15.0.14');
    assert.equal(from('builder-util')('cross-spawn/package.json').version, '7.1.1');
    assert.deepEqual(glob.sync('{a*,b*}', { cwd: dir, nonull: true }), ['a*', 'b*']);
    assert.deepEqual(glob.sync('{.a*,b*}', { cwd: dir, nonull: true }), ['.a*', 'b*']);
    fs.mkdirSync(path.join(dir, 'deep'));
    for (const f of ['a.js', '.a.js', 'deep/b.png', 'deep/.b.png']) fs.writeFileSync(path.join(dir, f), 'fixture');
    assert.deepEqual(glob.sync('**/*.{js,png}', { cwd: dir }).sort(), ['a.js', 'deep/b.png']);
    assert.deepEqual(glob.sync('**/*.{js,png}', { cwd: dir, dot: true, ignore: '**/.b.png' }).sort(), ['.a.js', 'a.js', 'deep/b.png']);
    const matches = await new Promise((resolve, reject) => glob('**/*', { cwd: dir, nodir: true }, (e, x) => e ? reject(e) : resolve(x)));
    assert.deepEqual(matches.sort(), ['a.js', 'deep/b.png']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('official amplification guard survives the legacy bridge under a deadline', () => {
  for (const consumer of ['glob', 'app-builder-lib']) {
    const program = `const assert=require('node:assert/strict'),{createRequire}=require('node:module');const m=createRequire(process.argv[1])('minimatch');assert.throws(()=>new m.Minimatch(Array(30).fill('**/../a/b').join('/'),{optimizationLevel:2,braceExpandMax:64}),{name:'RangeError',message:/too many patterns/});`;
    const r = spawnSync(process.execPath, ['-e', program, location(consumer) + '/package.json'], { timeout: 5000, maxBuffer: 8192 });
    assert.equal(r.status, 0, r.error?.message || r.stderr.toString());
  }
});
for (const folder of ['app', 'app [fixture]']) test('ASAR packs the installed inputs through the supported glob callback in ' + folder, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mindex-asar-shared-'));
  try {
    const input = path.join(dir, folder);
    const file = path.join(dir, 'app.asar');
    fs.mkdirSync(input);
    fs.writeFileSync(path.join(input, 'index.html'), 'fixture');
    fs.writeFileSync(path.join(input, '.asset'), 'metadata');
    const asar = require(location('@electron/asar'));
    // ASAR 3 returns its output stream after calling end(), while the final
    // write can still be pending. Wait before extracting archived bytes.
    await finished(await asar.createPackage(input, file));
    assert.equal(asar.extractFile(file, 'index.html').toString(), 'fixture');
    assert.equal(asar.extractFile(file, '.asset').toString(), 'metadata');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
