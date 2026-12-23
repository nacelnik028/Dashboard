'use strict';
// The data folder holds keys and the sign-in to Discord. Windows lets a new folder inherit its rights from the one above, which
// other accounts on the PC may be able to read, so here it is left only to the user, the system and administrators.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SYSTEM = 'S-1-5-18', ADMINISTRATORS = 'S-1-5-32-544';

function keepPrivate(folder) {
  if (process.platform !== 'win32') return fs.chmodSync(folder, 0o700);
  const run = (name, ...args) => execFileSync(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', name), args,
    { encoding: 'latin1', windowsHide: true, timeout: 20000, stdio: ['ignore', 'pipe', 'pipe'] });
  const user = /S-1-[\d-]+/.exec(run('whoami.exe', '/user', '/fo', 'csv', '/nh'))?.[0];
  if (!user) throw new Error('Windows neřekly, kdo je přihlášený.');
  run('icacls.exe', folder, '/inheritance:r', '/grant:r', ...[user, SYSTEM, ADMINISTRATORS].map((who) => `*${who}:(OI)(CI)F`), '/q');
}

module.exports = { keepPrivate };
