'use strict';
// A whole panel for tests: real server and real files, but Windows and Discord are only pretended. Nothing here touches the PC.
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../../lib/app.js');

function fakeHelper(answers = {}) {
  const calls = [];
  const usual = {
    state: () => ({ volume: 40, muted: 0, mic: 0, net: '[0,0]', media: null }),
    apps: () => [{ name: 'Zebra', id: 'zebra' }, { name: 'Discord', id: 'discord' }],
    mixer: () => JSON.stringify({ peak: 0, apps: [{ path: 'C:\\hra.exe', name: 'Hra', volume: 50, muted: false, peak: 0, active: true }], outputs: [{ id: 'out', name: 'Sluchátka', current: true }] }),
    top: () => '[]', drives: () => '[]', notices: () => ({ access: true, ids: [], fresh: [] }), windows: () => '[]', target: () => ({ path: '', args: '' }), screens: () => 1,
  };
  return {
    calls,
    of: (cmd) => calls.filter((c) => c.cmd === cmd),
    async ask(cmd, args = {}) { calls.push({ cmd, ...args }); return (answers[cmd] || usual[cmd] || (() => true))(args); },
    stop() {},
  };
}
function fakeDiscord(more = {}) {
  const d = { sharing: false, calls: [] };
  const note = (name) => (...a) => { d.calls.push([name, ...a]); };
  return Object.assign(d, { snapshot: () => ({ status: 'ready', recent: [], sharing: d.sharing }), start() {}, stop() {}, mayShare() {}, hasAvatar: () => false,
    guilds: async () => [], channels: async () => [], people: async () => [], sounds: async () => [], play: note('play'), join: note('join'), setUser: note('setUser'), setup: note('setup'),
    authorize: note('authorize'), toggleMute: note('toggleMute'), toggleDeaf: note('toggleDeaf'), leave: note('leave'), toggleCamera: note('toggleCamera'), toggleShare: note('toggleShare') }, more);
}

// With `dir` the data stay there afterwards, so the same PC can start again.
async function startPanel(t, { answers, files = {}, host = '127.0.0.1', at = 0, dir, ...options } = {}) {
  const data = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'panel-'));
  for (const [f, value] of Object.entries({ 'settings.json': { notify: 'off' }, ...files })) fs.writeFileSync(path.join(data, f), typeof value === 'string' ? value : JSON.stringify(value));
  const helper = fakeHelper(answers), discord = fakeDiscord(), pins = [];
  const app = createApp({ data, helper, discord: () => discord, onPin: (p) => pins.push(p), log() {}, graphics: false, ...options });
  await app.start();
  await new Promise((done) => app.front.listen(at, host, done));
  t.after(async () => { await app.stop(); if (!dir) fs.rmSync(data, { recursive: true, force: true }); });
  const { port } = app.front.address();

  // `tls` and `at` choose the way in: encrypted or plain, over the PC's own address or the one for the home network.
  function ask(method, url, { body, raw, cookie, tls = true, at = '127.0.0.1', headers = {} } = {}) {
    return new Promise((resolve, reject) => {
      const req = (tls ? https : http).request({ host: at, port, method, path: url, rejectUnauthorized: false, agent: false,
        headers: { ...(method === 'GET' ? {} : { 'X-Deck': '1' }), ...(cookie ? { Cookie: cookie } : {}), ...headers } }, (res) => {
        const cert = tls ? res.socket.getPeerX509Certificate() : null, parts = [];
        res.on('data', (d) => parts.push(d));
        res.on('end', () => {
          const text = Buffer.concat(parts).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch { /* not every answer is JSON */ }
          resolve({ status: res.statusCode, headers: res.headers, text, json, cert, cookie: res.headers['set-cookie']?.[0].split(';')[0] });
        });
      });
      req.on('error', reject);
      req.end(raw ?? (body ? JSON.stringify(body) : undefined));
    });
  }
  const pair = async (more = {}) => { const r = await ask('POST', '/api/pair', { ...more, body: { pin: app.devices.pin(), ...more.body } }); return { ...r, cookie: r.cookie }; };
  return { app, data, helper, discord, pins, port, ask, pair };
}
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

module.exports = { startPanel, fakeHelper, fakeDiscord, wait };
