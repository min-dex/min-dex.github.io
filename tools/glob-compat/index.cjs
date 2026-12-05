// ASAR 3 and rimraf 2 still expect the callback and sync forms of glob.
const modern = require('glob');
const { braceExpand } = require('minimatch');

function complete(matches, pattern, options) {
  if (!matches.length && options.nonull) return braceExpand(pattern, options);
  // Glob 7 returned forward-slash path strings on Windows too.
  return process.platform === 'win32' ? matches.map(file => file.replaceAll('\\', '/')) : matches;
}

function glob(pattern, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  modern.glob(pattern, options)
    .then(matches => complete(matches, pattern, options))
    .then(matches => callback(null, matches), callback);
}

glob.glob = glob;
glob.sync = (pattern, options = {}) => complete(modern.globSync(pattern, options), pattern, options);
glob.hasMagic = modern.hasMagic;
module.exports = glob;
