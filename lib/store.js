'use strict';
// Small JSON files in the data folder.
const fs = require('node:fs');

// A file written halfway (power cut) would be lost, so the new one replaces the old one at once.
function writeJson(file, value) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

module.exports = { writeJson, readJson };
