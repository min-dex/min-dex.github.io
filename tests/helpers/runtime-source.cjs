// Source-extraction fixtures follow the production ownership boundary.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
function readRuntimeSource(name) {
  const files = name === 'app.js'
    ? ['app.js', 'mindex.presenter-live.js', 'mindex.presenter-board.js', 'mindex.presenter-media-state.js', 'mindex.presenter-controller.js', 'mindex.presenter-ui.js']
    : name === 'mindex.presenter.js' ? ['mindex.presenter-praise.js', 'mindex.presenter.js'] : [name];
  return files.map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
}
// Returns one top-level function declaration (column 0) by name, so tests keep
// exercising the real implementation after helpers move between files.
function extractFunction(source, name) {
  const match = new RegExp(`^(?:async )?function\\*? ${name}\\(`, 'm').exec(source);
  if (!match) {
    // Top-level const tables (column 0), e.g. alias maps used by helpers.
    const decl = new RegExp(`^const ${name} = (.)`, 'm').exec(source);
    if (!decl) throw new Error(`Function not found: ${name}`);
    const opener = decl[1];
    const close = opener === '{' ? '\n};' : opener === '[' ? '\n];' : ';\n';
    const stop = source.indexOf(close, decl.index);
    if (stop < 0) throw new Error(`Declaration end not found: ${name}`);
    // var keeps re-running harnesses idempotent inside one vm context.
    return 'var' + source.slice(decl.index + 5, stop + close.length).replace(/^ /, ' ') + '\n';
  }
  const end = source.indexOf('\n}\n', match.index);
  if (end < 0) throw new Error(`Function end not found: ${name}`);
  return source.slice(match.index, end + 2);
}
module.exports = { readRuntimeSource, extractFunction };
