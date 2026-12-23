'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const https = require('node:https');
const { startPanel, wait } = require('./lib/panel.js');
const { createDevices, deviceName, KEEP, MOST } = require('../lib/devices.js');
const { createIdentity } = require('../lib/cert.js');

test('bez spárování nejde na panelu udělat vůbec nic', async (t) => {
  const p = await startPanel(t);
  const before = p.helper.calls.filter((c) => c.cmd !== 'state').length;
  assert.ok(p.app.routes.length > 35);
  for (const route of p.app.routes) {
    const [method, url] = route.split(' ');
    for (const tls of [true, false]) assert.equal((await p.ask(method, url, { tls, body: method === 'GET' ? undefined : {} })).status, 401, route);
  }
  assert.equal(p.helper.calls.filter((c) => c.cmd !== 'state').length, before, 'Windows se o ničem nedozvěděly');
});

test('spárovaný tablet: klíč jde jen šifrovaně a platí jen tam', async (t) => {
  const p = await startPanel(t), r = await p.pair();
  assert.match(r.headers['set-cookie'][0], /^__Host-deck=[a-f0-9]{64}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000; Secure$/);
  assert.equal((await p.ask('GET', '/api/state', { cookie: r.cookie })).status, 200);
  const stolen = r.cookie.replace('__Host-', '');
  assert.equal((await p.ask('GET', '/api/state', { cookie: stolen, tls: false })).status, 401);
  assert.ok(!fs.readFileSync(path.join(p.data, 'pairing.json'), 'utf8').includes(stolen.split('=')[1]), 'na disku je jen otisk');
});

test('z domácí sítě se nešifrovaně nejde dostat k ničemu', async (t) => {
  const p = await startPanel(t, { isThisPC: () => false }), plain = (m, u, o) => p.ask(m, u, { tls: false, ...o });
  const home = await plain('GET', '/?x=1');
  assert.equal(home.status, 302);
  assert.equal(home.headers.location, `https://127.0.0.1:${p.port}/?x=1`);
  assert.equal((await plain('GET', '/', { headers: { Host: 'a.cz/\\evil' } })).headers.location, `https://127.0.0.1:${p.port}/`);
  assert.equal((await plain('POST', '/api/pair', { body: { pin: p.app.devices.pin() } })).status, 403);
  assert.deepEqual((await plain('GET', '/api/state')).json, { build: 'sifrovane' });
  assert.equal((await plain('GET', '/api/config')).status, 403);
});

test('cizí stránka panel neovládne', async (t) => {
  const p = await startPanel(t), { cookie } = await p.pair({ tls: false });
  assert.equal((await p.ask('GET', '/api/state', { tls: false, cookie, headers: { Host: 'podvrh.example' } })).status, 403);
  assert.equal((await p.ask('POST', '/api/action', { tls: false, cookie, body: { action: 'lock' }, headers: { 'X-Deck': '' } })).status, 403);
  assert.equal(p.helper.of('lock').length, 0);
});

test('PIN: po pěti pokusech je minutu zavřeno', async (t) => {
  const p = await startPanel(t);
  for (let i = 0; i < 5; i++) assert.equal((await p.ask('POST', '/api/pair', { body: { pin: 'x' } })).status, 401);
  assert.equal((await p.pair()).status, 429);
});

test('jedenácté zařízení nikoho nevyhodí samo, vybere si uživatel', async (t) => {
  const p = await startPanel(t), first = await p.pair({ headers: { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140 Safari/537' } });
  await wait(5);
  const rest = [];
  for (let i = 1; i < MOST; i++) rest.push(await p.pair());
  await p.ask('GET', '/api/state', { cookie: rest[0].cookie });
  const full = await p.pair();
  assert.equal(full.status, 409);
  assert.equal(full.json.full.name, 'Chrome na Linuxu');
  assert.equal((await p.ask('GET', '/api/state', { cookie: first.cookie })).status, 200, 'nikdo zatím neodešel');
  // It has just been used, so now another one is the oldest and the old answer no longer counts.
  assert.equal((await p.pair({ body: { replace: full.json.full.id } })).status, 409);
  const next = (await p.pair()).json.full.id;
  assert.equal((await p.pair({ body: { replace: next } })).status, 200);
  assert.equal(p.app.devices.list().length, MOST);
});

test('odpojení jednoho zařízení: ostatní zůstanou, jeho spojení skončí a PIN je nový', async (t) => {
  const p = await startPanel(t), a = await p.pair(), b = await p.pair(), pin = p.app.devices.pin();
  const events = await new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: p.port, path: '/api/events', headers: { Cookie: b.cookie }, rejectUnauthorized: false, agent: false }, resolve).on('error', reject));
  const ended = new Promise((done) => events.on('close', done).resume());
  await p.ask('POST', '/api/mouse', { cookie: b.cookie, body: { button: 0, what: 1 } });
  const list = (await p.ask('GET', '/api/devices', { cookie: a.cookie })).json;
  assert.deepEqual(list.map((d) => d.me).sort(), [false, true]);
  assert.ok(list.every((d) => !('hash' in d)));
  assert.equal((await p.ask('POST', '/api/devices/remove', { cookie: a.cookie, body: { id: list.find((d) => !d.me).id } })).status, 200);
  await ended;
  assert.equal((await p.ask('GET', '/api/state', { cookie: b.cookie })).status, 401);
  assert.equal((await p.ask('GET', '/api/state', { cookie: a.cookie })).status, 200);
  assert.deepEqual(p.pins, [p.app.devices.pin()]);
  assert.notEqual(p.pins[0], pin);
  assert.equal(p.helper.of('mouse').at(-1).what, 2, 'co drželo, to pustilo');
});

test('zařízení: staré párování neplatí, nepoužité po čase skončí, používané se prodlužuje', (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'panel-')), 'pairing.json');
  t.after(() => fs.rmSync(path.dirname(file), { recursive: true }));
  fs.writeFileSync(file, JSON.stringify(['0'.repeat(64)]));
  let now = 1e12;
  const d = createDevices(file, { now: () => now });
  assert.deepEqual(d.list(), []);
  const token = d.pair({ pin: d.pin(), agent: '', local: false });
  assert.equal(d.renew(d.find(token, false)), false);
  now += 86400000 * 2;
  assert.equal(d.renew(d.find(token, false)), true);
  now += KEEP - 1000;
  assert.ok(createDevices(file, { now: () => now }).find(token, false), 'přežije restart');
  assert.ok(d.find(token, false));
  now += KEEP + 1000;
  assert.equal(d.find(token, false), null);
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140'), 'Edge na Windows');
});

test('certifikát: prohlížeč ho umí ověřit a s novou adresou zůstane stejný klíč', async (t) => {
  const p = await startPanel(t), { cert } = await p.ask('GET', '/');
  const status = await new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: p.port, path: '/', ca: cert.toString(), agent: false }, (r) => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  assert.equal(status, 200, 'OpenSSL ho přijme bez výjimky');
  assert.equal(cert.ca, false, 'nemůže podepisovat cizí stránky');
  assert.equal(Buffer.from((await p.ask('GET', '/panel.crt')).headers['content-type']).toString(), 'application/x-x509-ca-cert');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  let ips = ['127.0.0.1', '192.168.1.20'];
  const id = createIdentity(dir, () => ({ dns: ['localhost'], ips })), old = id.options().cert;
  assert.equal(id.refresh(), false);
  ips = ['127.0.0.1', '192.168.1.77'];
  assert.equal(id.refresh(), true);
  assert.notEqual(id.options().cert, old);
  const again = createIdentity(dir, () => ({ dns: ['localhost'], ips }));
  assert.equal(again.pin, id.pin);
  assert.match(again.code, /^([0-9A-F]{4} ){3}[0-9A-F]{4}$/);
});

test('velký soubor dostane srozumitelnou odpověď, ne přerušené spojení', async (t) => {
  const p = await startPanel(t), { cookie } = await p.pair();
  const r = await p.ask('POST', '/api/image', { cookie, raw: Buffer.alloc(6e6) });
  assert.equal(r.status, 413);
  assert.match(r.json.error, /moc velký/);
  assert.equal((await p.ask('POST', '/api/image', { cookie, raw: Buffer.from('<svg onload=1>') })).status, 400);
});
