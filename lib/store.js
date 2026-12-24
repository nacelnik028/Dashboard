'use strict';
// Small JSON files in the data folder.
const fs = require('node:fs');
const path = require('node:path');

// A file written halfway (power cut) would be lost, so the new one replaces the old one at once.
function writeJson(file, value) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

// A damaged file is kept beside the new one, so what was in it can still be saved by hand.
function setAside(file) {
  const backup = file.replace('.json', `.vadny-${Date.now()}.json`);
  fs.copyFileSync(file, backup);
  return backup;
}
function asideOf(file) {
  const dir = path.dirname(file), start = path.basename(file, '.json') + '.vadny-';
  return fs.readdirSync(dir).filter((f) => f.startsWith(start)).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
}

module.exports = { writeJson, readJson, setAside, asideOf };
