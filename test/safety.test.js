'use strict';
// What must hold even when something goes wrong or somebody at home is not kind.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { startPanel, wait } = require('./lib/panel.js');
const { createDevices, KEEP, MOST } = require('../lib/devices.js');
const { createHelper } = require('../lib/helper.js');
const { createIdentity } = require('../lib/cert.js');
const { keepPrivate } = require('../lib/private.js');
const { isHomeName } = require('../lib/net.js');

const folder = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const listen = (p, cookie) => new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: p.port, path: '/api/events', headers: { Cookie: cookie }, rejectUnauthorized: false, agent: false }, resolve).on('error', reject));

test('PIN: každé další zavření trvá déle, správný PIN ho zruší a PC má vlastní dveře', (t) => {
  let now = 1e12;
  const d = createDevices(path.join(folder(t), 'pairing.json'), { now: () => now }), bad = (local = false) => { try { d.pair({ pin: 'x', local }); } catch (e) { return e.status; } };
  const closedFor = () => { let min = 0; while (bad() === 429) { now += 60000; min++; } return min; };
  const round = (n) => { for (let i = 0; i < n; i++) assert.equal(bad(), 401); return closedFor(); };
  // The try that finds the door open again is already the first wrong one of the next round.
  assert.deepEqual([round(5), round(4), round(4), round(4)], [1, 2, 4, 8]);
  for (let i = 0; i < 6; i++) round(4);
  assert.equal(round(4), 60, 'víc než hodina to není');
  for (let i = 0; i < 4; i++) bad();
  assert.equal(bad(), 429);
  assert.ok(d.pair({ pin: d.pin(), local: true }), 'na samotném PC se spárovat jde pořád');
  now += 3600000;
  assert.ok(d.pair({ pin: d.pin(), local: false }));
  assert.equal(round(5), 1);
});

test('kdo ze seznamu zmizí, tomu skončí i otevřené spojení', async (t) => {
  const p = await startPanel(t), first = await p.pair(), events = await listen(p, first.cookie);
  const ended = new Promise((done) => events.on('close', done).resume());
  await wait(5);
  for (let i = 1; i < MOST; i++) await p.pair();
  assert.equal((await p.pair({ body: { replace: (await p.pair()).json.full.id } })).status, 200);
  await ended;

  let now = 1e12;
  const gone = [], d = createDevices(path.join(folder(t), 'pairing.json'), { now: () => now, onGone: (id) => gone.push(id) });
  d.pair({ pin: d.pin(), local: false });
  const [{ id }] = d.list();
  now += KEEP + 1;
  assert.deepEqual([d.list(), gone], [[], [id]]);
});

test('baterku hlásí jen tablet, který má otevřený panel', async (t) => {
  const p = await startPanel(t), { cookie } = await p.pair(), report = () => p.ask('POST', '/api/tablet', { body: { battery: 3 } });
  assert.equal((await report()).status, 401);
  assert.equal((await p.ask('GET', '/api/state', { cookie })).json.tablet, null);
  const events = await listen(p, cookie);
  assert.equal((await report()).status, 200);
  assert.equal((await p.ask('GET', '/api/state', { cookie })).json.tablet.battery, 3);
  events.destroy();
});

test('veřejnou adresou se panel neotevře ani přes tunel na tomhle PC', async (t) => {
  const p = await startPanel(t);
  for (const ok of ['192.168.1.20:8420', '10.0.0.5', 'localhost:8420', 'HerniPC:8420', 'pc.local', 'pc.home.arpa', '[fe80::1]:8420']) assert.ok(isHomeName(ok), ok);
  for (const no of ['panel.example.com', '8.8.8.8', '10.evil.com', '192.168.1.1.nip.io', 'a.local.evil.com', '', undefined, 'a/b']) assert.ok(!isHomeName(no), String(no));
  for (const url of ['/', '/api/state']) assert.equal((await p.ask('GET', url, { headers: { Host: 'panel.example.com' } })).status, 403);
  assert.equal((await p.ask('POST', '/api/pair', { headers: { Host: 'panel.example.com' }, body: { pin: p.app.devices.pin() } })).status, 403);
  assert.equal(p.app.devices.list().length, 0);
});

test('nedokončený požadavek nedrží spojení navždy a jedno zařízení jich nemá bez konce', async (t) => {
  const p = await startPanel(t, { isThisPC: () => false, limits: { most: 5, patience: { headersTimeout: 300, requestTimeout: 600, connectionsCheckingInterval: 100 } } });
  const { cookie } = await p.pair(), events = await listen(p, cookie);
  let news = 0, over = false;
  events.on('data', () => { news++; }).on('close', () => { over = true; });
  const open = (text) => new Promise((done) => { const s = net.connect(p.port, '127.0.0.1', () => s.write(text)), at = Date.now(); s.on('error', () => {}).on('data', () => {}).on('close', () => done(Date.now() - at)); });
  const slow = [open('GET / HTTP/1.1\r\nX: '), open('POST /api/pair HTTP/1.1\r\nHost: x\r\nContent-Length: 9\r\n\r\n{')];
  const many = await Promise.all([...slow, ...Array.from({ length: 6 }, () => open('GET / HTTP/1.1\r\nX: '))]);
  assert.ok(many.every((ms) => ms < 5000), many.join());
  assert.ok(many.filter((ms) => ms < 250).length >= 4, 'přebytečná skončí hned: ' + many.join());
  assert.ok(!over && news > 0, 'otevřený panel tím netrpí');
  assert.equal((await p.ask('GET', '/api/state', { cookie })).status, 200);
  events.destroy();
});

// A stand-in for PowerShell: 'hang' never answers, everything else says how it is called.
const STAND_IN = [process.execPath, '-e', `require('readline').createInterface({ input: process.stdin }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.cmd === 'hang') for (;;);
  console.log(JSON.stringify({ id: m.id, ok: true, data: m.cmd + ' ' + process.pid }));
});`];
test('zaseknutý pomocník se nahradí a co čekalo moc dlouho, se už nezmáčkne', async (t) => {
  const h = createHelper({ command: STAND_IN });
  t.after(() => h.stop());
  const first = await h.ask('keys'), hung = assert.rejects(h.ask('hang', {}, 700), /helper-timeout/);
  await assert.rejects(h.ask('keys', {}, 100), /helper-timeout/, 've frontě se čeká jen omezeně');
  await Promise.all([hung, assert.rejects(h.ask('keys', {}, 5000), /helper-stopped/)]);
  const next = await h.ask('keys', {}, 10000);
  assert.match(next, /^keys \d+$/);
  assert.notEqual(next, first);
});

test('aplikaci, kterou panel při startu neznal, zkusí najít znovu', async (t) => {
  let list = [];
  const config = { pages: [{ id: 'p', name: 'A', buttons: [{ id: 'a', label: 'Hra', type: 'app', appId: 'hra' }, { id: 'b', label: 'Pryč', type: 'app', appId: 'neni' }] }] };
  const p = await startPanel(t, { answers: { apps: () => list }, files: { 'config.json': config } }), { cookie } = await p.pair();
  list = [{ name: 'Hra', id: 'hra' }];
  assert.equal((await p.ask('POST', '/api/press', { cookie, body: { id: 'a' } })).status, 200);
  assert.equal(p.helper.of('app')[0].appId, 'hra');
  assert.match((await p.ask('POST', '/api/press', { cookie, body: { id: 'b' } })).json.error, /už na PC není/);
});

test('výchozí tlačítka bez seznamu aplikací se neuloží natrvalo', async (t) => {
  const none = await startPanel(t, { answers: { apps: () => { throw new Error('helper-timeout'); } } }), some = await startPanel(t);
  assert.deepEqual([none, some].map((p) => fs.existsSync(path.join(p.data, 'config.json'))), [false, true]);
});

test('odpověď na stisk nečeká na PC, které zrovna usíná', async (t) => {
  let asleep = false;
  const p = await startPanel(t, { answers: { state: () => (asleep ? new Promise(() => {}) : { volume: 1, muted: 0, mic: 0, net: '[0,0]', media: null }), sleep: () => { asleep = true; return new Promise(() => {}); } } });
  const { cookie } = await p.pair(), at = Date.now();
  assert.equal((await p.ask('POST', '/api/action', { cookie, body: { action: 'sleep' } })).status, 200);
  assert.ok(Date.now() - at < 4000);
});

test('klíč PC se nepřepíše jen proto, že zrovna nejde přečíst', (t) => {
  const dir = folder(t), names = () => ({ dns: ['localhost'], ips: ['127.0.0.1'] });
  fs.mkdirSync(path.join(dir, 'tls-key.pem')); // reading a folder fails the same way as a locked file
  assert.throws(() => createIdentity(dir, names));
  assert.ok(fs.statSync(path.join(dir, 'tls-key.pem')).isDirectory());
});

test('do složky s klíči se dostane jen uživatel, systém a správci', (t) => {
  const dir = folder(t), secret = path.join(dir, 'tls-key.pem');
  fs.writeFileSync(secret, 'x');
  if (process.platform !== 'win32') { keepPrivate(dir); assert.equal(fs.statSync(dir).mode & 0o777, 0o700); return; }
  const icacls = (...a) => execFileSync('icacls.exe', a, { encoding: 'latin1' }), who = (f) => (icacls(f).match(/:\(/g) || []).length;
  icacls(dir, '/grant', '*S-1-1-0:(OI)(CI)R'); // everyone may read the folder above and so this one too
  const parent = path.join(dir, 'data'), key = path.join(parent, 'key.pem');
  fs.mkdirSync(parent);
  fs.writeFileSync(key, 'x');
  const before = who(key);
  keepPrivate(parent);
  assert.ok(before > 3, String(before));
  assert.deepEqual([who(parent), who(key)], [3, 3]);
  fs.writeFileSync(key, 'y');
  fs.writeFileSync(path.join(parent, 'new.pem'), 'x');
  assert.equal(who(path.join(parent, 'new.pem')), 3, 'platí i pro nové soubory');
});
