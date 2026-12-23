'use strict';
// Talks to helper.ps1, which does everything that only Windows itself can do.
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

// Two helpers run: one answers slow questions, the other only presses things, so touches never wait in line.
const SLOW = new Set(['state', 'apps', 'icon', 'fileicon', 'top', 'drives', 'seek', 'sleep', 'power', 'screenoff', 'notices', 'steam',
  'controls', 'press', 'clickat', 'discordshow', 'screens', 'look']);

function createHelper() {
  let closing = false, nextId = 1;

  function start() {
    const pending = new Map();
    let proc = null;
    (function run() {
      proc = spawn('powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'helper.ps1')],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      proc.stdin.on('error', () => {});
      proc.stderr.on('data', (d) => console.error('[helper]', String(d).trim()));
      readline.createInterface({ input: proc.stdout }).on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        clearTimeout(p.timer);
        if (msg.ok) p.resolve(msg.data); else p.reject(new Error(msg.error));
      });
      proc.on('error', (e) => console.error('[helper]', e.message));
      proc.on('close', () => {
        for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('helper-stopped')); }
        pending.clear();
        if (!closing) setTimeout(run, 1500);
      });
    })();
    return {
      kill: () => proc.kill(),
      ask: (cmd, args, timeout) => new Promise((resolve, reject) => {
        const id = nextId++;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('helper-timeout')); }, timeout);
        pending.set(id, { resolve, reject, timer });
        proc.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n');
      }),
    };
  }

  const reader = start(), presser = start();
  return {
    ask: (cmd, args = {}, timeout = 15000) => (SLOW.has(cmd) ? reader : presser).ask(cmd, args, timeout),
    stop() { closing = true; reader.kill(); presser.kill(); },
  };
}

module.exports = { createHelper };
