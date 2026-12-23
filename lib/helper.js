'use strict';
// Talks to helper.ps1, which does everything that only Windows itself can do.
const path = require('node:path');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

// Two helpers run: one answers slow questions, the other only presses things, so touches never wait in line.
const SLOW = new Set(['state', 'apps', 'icon', 'fileicon', 'top', 'drives', 'seek', 'sleep', 'power', 'screenoff', 'notices', 'steam',
  'target', 'controls', 'press', 'clickat', 'discordshow', 'screens', 'look']);
const POWERSHELL = ['powershell.exe', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, '..', 'helper.ps1')];
const FIRST = 60000; // the first answer waits until Windows has prepared the whole script

function createHelper({ command = POWERSHELL } = {}) {
  let closing = false, nextId = 1;

  function start() {
    // The helper gets one request at a time. What has waited here for too long is never sent, so nothing is pressed late.
    const queue = [];
    let proc = null, current = null, awake = false;

    function next() {
      if (current || !proc || !queue.length) return;
      const r = current = queue.shift();
      clearTimeout(r.timer);
      r.timer = setTimeout(stuck, awake ? r.timeout : Math.max(r.timeout, FIRST));
      proc.stdin.write(JSON.stringify({ id: r.id, cmd: r.cmd, ...r.args }) + '\n');
    }
    // A helper that does not answer would hold up everything after it for good; a new one takes its place.
    function stuck() {
      const p = proc, r = current;
      proc = current = null;
      r.reject(new Error('helper-timeout'));
      p.kill();
    }
    function run() {
      if (closing) return;
      const p = proc = spawn(command[0], command.slice(1), { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      awake = false;
      p.stdin.on('error', () => {});
      p.stderr.on('data', (d) => console.error('[helper]', String(d).trim()));
      readline.createInterface({ input: p.stdout }).on('line', (line) => {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        const r = current;
        if (p !== proc || !r || r.id !== msg.id) return;
        awake = true;
        current = null;
        clearTimeout(r.timer);
        if (msg.ok) r.resolve(msg.data); else r.reject(new Error(msg.error));
        next();
      });
      p.on('error', (e) => console.error('[helper]', e.message));
      p.on('close', () => {
        proc = null;
        for (const r of [current, ...queue.splice(0)]) if (r) { clearTimeout(r.timer); r.reject(new Error('helper-stopped')); }
        current = null;
        if (!closing) setTimeout(run, 1500);
      });
      next();
    }
    run();
    return {
      kill: () => proc?.kill(),
      ask: (cmd, args, timeout) => new Promise((resolve, reject) => {
        const r = { id: nextId++, cmd, args, timeout, resolve, reject };
        r.timer = setTimeout(() => { queue.splice(queue.indexOf(r), 1); reject(new Error('helper-timeout')); }, timeout);
        queue.push(r);
        next();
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
