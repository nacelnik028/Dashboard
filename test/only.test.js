'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const path = require('node:path');
const { startPanel } = require('./lib/panel.js');
const { cleanMac, readArp } = require('../lib/only.js');

const TABLET = 'A4:83:E7:12:34:56', OTHER = '3C:5A:B4:00:00:01';

// One address plays both the PC and whatever asks from the network; `net.mac` is what Windows would say about it.
async function home(t, more = {}) {
  const net = { here: true, mac: TABLET, asked: 0 };
  const p = await startPanel(t, { isThisPC: () => net.here, macOf: async () => { net.asked++; return net.mac; }, ...more });
  const pc = await p.pair({ tls: false });
  const from = (mac) => { net.here = false; net.mac = mac; };
  const allow = async (mac) => { net.here = true; return p.ask('PUT', '/api/only', { tls: false, cookie: pc.cookie, body: { mac } }); };
  return { p, net, pc, from, allow };
}

test('MAC adresa: pozná běžné zápisy a nesmysly odmítne', () => {
  for (const ok of ['a4:83:e7:12:34:56', 'A4-83-E7-12-34-56', 'a483.e712.3456', ' a483e7123456 ']) assert.equal(cleanMac(ok), TABLET, ok);
  for (const bad of ['', 'a4:83:e7:12:34', 'a4:83:e7:12:34:5g', 'ff:ff:ff:ff:ff:ff', '00:00:00:00:00:00', '01:00:5e:00:00:01', null, 5, {}]) assert.equal(cleanMac(bad), null, String(bad));
});

test('MAC adresa: z výpisu Windows vezme jen přesně tu IP adresu', () => {
  const text = '\r\nRozhraní: 192.168.1.10 --- 0x7\r\n  internetová adresa    fyzická adresa        typ\r\n  192.168.1.20          a4-83-e7-12-34-56     dynamická\r\n  192.168.1.2           3c-5a-b4-00-00-01     dynamická\r\n';
  assert.equal(readArp(text, '192.168.1.20'), TABLET);
  assert.equal(readArp(text, '192.168.1.2'), OTHER);
  assert.equal(readArp(text, '192.168.1.200'), null);
  assert.equal(readArp('No ARP Entries Found.', '192.168.1.20'), null);
});

test('bez napsané MAC adresy se nic nemění a nikdo se na ni neptá', async (t) => {
  const { p, net, from } = await home(t);
  from(OTHER);
  assert.equal((await p.pair()).status, 200);
  assert.equal(net.asked, 0);
});

test('s MAC adresou se připojí jen to jedno zařízení, i kdyby ostatní znala PIN nebo už byla spárovaná', async (t) => {
  const { p, from, allow } = await home(t);
  from(OTHER);
  const before = await p.pair();
  assert.equal((await allow('a4-83-e7-12-34-56')).json.mac, TABLET);

  from(OTHER);
  assert.equal((await p.pair()).status, 403);
  for (const [method, url] of [['GET', '/'], ['GET', '/js/panel.js'], ['GET', '/panel.crt'], ['GET', '/api/state'], ['POST', '/api/tablet'], ['POST', '/api/action']]) {
    for (const tls of [true, false]) assert.equal((await p.ask(method, url, { tls, cookie: before.cookie, body: method === 'POST' ? {} : undefined })).status, 403, `${method} ${url}`);
  }
  assert.deepEqual((await p.ask('GET', '/api/state', { cookie: before.cookie })).json.blocked, true);
  const page = await p.ask('GET', '/');
  assert.match(page.headers['content-type'], /text\/html/);
  assert.ok(page.text.includes(OTHER), 'ukáže, jakou má adresu');

  from(null);
  assert.equal((await p.ask('GET', '/')).status, 403, 'neznámá adresa taky ne');

  from(TABLET);
  const r = await p.pair();
  assert.equal(r.status, 200);
  assert.equal((await p.ask('GET', '/api/state', { cookie: r.cookie })).status, 200);
});

test('samotné PC se dostane na panel vždycky a jen na něm jde adresa změnit', async (t) => {
  const { p, net, pc, from, allow } = await home(t);
  assert.equal((await allow('nesmysl')).status, 400);
  await allow(TABLET);
  assert.equal((await p.ask('GET', '/api/state', { tls: false, cookie: pc.cookie })).status, 200);

  from(TABLET);
  const { cookie } = await p.pair();
  assert.deepEqual((await p.ask('GET', '/api/only', { cookie })).json, { mac: TABLET, here: false, yours: TABLET });
  assert.equal((await p.ask('PUT', '/api/only', { cookie, body: { mac: '' } })).status, 403);

  assert.equal((await allow('')).json.mac, '');
  from(OTHER);
  assert.equal((await p.pair()).status, 200, 'omezení je pryč');
  net.here = true;
  assert.deepEqual((await p.ask('GET', '/api/only', { tls: false, cookie: pc.cookie })).json, { mac: '', here: true, yours: null });
});

test('zařízení, které už smět nemá, přijde o otevřené spojení hned', async (t) => {
  const { p, from, allow } = await home(t);
  from(OTHER);
  const { cookie } = await p.pair();
  const events = await new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: p.port, path: '/api/events', headers: { Cookie: cookie }, rejectUnauthorized: false, agent: false }, resolve).on('error', reject));
  const ended = new Promise((done) => events.on('close', done).resume());
  await p.ask('GET', '/api/only', { cookie });
  // The PC asks from the same address here, so the panel has to remember who opened the connection.
  const agent = new https.Agent({ keepAlive: true, maxSockets: 1, rejectUnauthorized: false });
  t.after(() => agent.destroy());
  const state = () => new Promise((resolve, reject) => https.get({ host: '127.0.0.1', port: p.port, path: '/api/state', headers: { Cookie: cookie }, agent }, (r) => { r.resume(); r.on('end', () => resolve(r.statusCode)); }).on('error', reject));
  assert.equal(await state(), 200);
  await allow(TABLET);
  from(OTHER);
  assert.equal(await state(), 403, 'ani po spojení, které zůstalo otevřené');
  await ended;
});

test('omezení přežije restart a poškozený soubor nikoho cizího nepustí', async (t) => {
  const { p, allow } = await home(t);
  await allow(TABLET);
  assert.equal(JSON.parse(fs.readFileSync(path.join(p.data, 'only.json'), 'utf8')).mac, TABLET);
  for (const [saved, status] of [[{ mac: TABLET }, 403], ['{"mac":', 403], [{ mac: 'cokoliv' }, 403], [{ mac: '' }, 200]]) {
    const again = await startPanel(t, { files: { 'only.json': saved }, isThisPC: () => false, macOf: async () => OTHER });
    assert.equal((await again.ask('GET', '/')).status, status, JSON.stringify(saved));
  }
});
