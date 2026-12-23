'use strict';
// Bash for the tablet's scripts: the system one on Linux, the one that comes with Git on Windows. Null when there is none.
const fs = require('node:fs');
const { spawnSync, spawn } = require('node:child_process');

const candidates = process.platform === 'win32'
  ? [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && process.env.LOCALAPPDATA + '\\Programs'].filter(Boolean).map((d) => d + '\\Git\\bin\\bash.exe').filter((f) => fs.existsSync(f))
  : ['/bin/bash'];
const bash = candidates.find((b) => spawnSync(b, ['-c', 'command -v openssl curl sha256sum'], { windowsHide: true }).status === 0) || null;
// C:\a\b is /c/a/b there.
const inside = (p) => (process.platform === 'win32' ? '/' + p[0].toLowerCase() + p.slice(2).replaceAll('\\', '/') : p);
function run(script, args = [], env = {}) {
  return new Promise((resolve) => {
    const p = spawn(bash, [script, ...args], { env: { ...process.env, ...env }, windowsHide: true });
    let text = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { text += d; });
    p.stdin.end();
    p.on('close', (code) => resolve({ code, text }));
  });
}

module.exports = { bash, inside, run };
