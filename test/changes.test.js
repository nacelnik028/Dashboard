'use strict';
// The tablet and the editor changing the same panel, through the scripts the browser really runs.
const test = require('node:test');
const assert = require('node:assert/strict');
const { startPanel } = require('./lib/panel.js');

const url = (id, label = id) => ({ id, label, type: 'url', url: 'https://example.com/' });
const CONFIG = { pages: [{ id: 'p1', name: 'Jedna', buttons: [url('a'), url('b'), url('c')] }, { id: 'p2', name: 'Dvě', buttons: [url('d')] }] };
const names = (c) => c.pages.map((p) => p.id + ':' + p.buttons.map((b) => b.label).join('')).join(' ');

// The page's scripts expect a browser; this is all of it they need here.
async function tablet(t) {
  const p = await startPanel(t, { files: { 'config.json': CONFIG } }), { cookie } = await p.pair();
  Object.assign(globalThis, { window: globalThis, parent: globalThis, location: { search: '', origin: '' }, document: { querySelectorAll: () => [], getElementById: () => null } });
  globalThis.fetch = async (path, { method, body }) => { const r = await p.ask(method, path, { cookie, raw: body }); return { status: r.status, ok: r.status < 400, json: async () => r.json }; };
  const { S } = await import('../public/js/state.js'), changes = await import('../public/js/changes.js');
  S.config = null;
  await changes.loadConfig();
  // A change from another device that this one does not know about yet.
  const other = async (edit) => { const v = p.app.config.view(), c = structuredClone(v.config); edit(c); p.app.config.save(c, v.rev); };
  return { S, ...changes, other, now: () => p.app.config.get(), p, cookie };
}

test('zastaralé rozložení server odmítne a pošle nové', async (t) => {
  const p = await startPanel(t, { files: { 'config.json': CONFIG } }), { cookie } = await p.pair();
  const first = (await p.ask('GET', '/api/config', { cookie })).json;
  const ok = await p.ask('PUT', '/api/config', { cookie, body: { rev: first.rev, config: { ...first.config, home: { note: 'PC' } } } });
  assert.equal(ok.status, 200);
  const late = await p.ask('PUT', '/api/config', { cookie, body: first });
  assert.equal(late.status, 409);
  assert.equal(late.json.config.home.note, 'PC');
  assert.equal((await p.ask('PUT', '/api/config', { cookie, body: { config: first.config } })).status, 409, 'ani bez čísla verze');
  assert.equal(p.app.config.get().home.note, 'PC');
});

test('úprava na tabletu a na PC zároveň: zůstanou obě', async (t) => {
  const x = await tablet(t);
  await x.other((c) => { c.home.note = 'z PC'; c.pages.reverse(); });
  await x.changeConfig((c) => { x.findButton('b', c).label = 'B'; });
  assert.equal(names(x.now()), 'p2:d p1:aBc');
  assert.equal(x.now().home.note, 'z PC');
  assert.equal(x.S.page, 1, 'otevřená zůstala stejná stránka');
});

test('přesun hýbe jen jedním tlačítkem', async (t) => {
  const x = await tablet(t);
  await x.other((c) => { c.pages[0].buttons.push(url('n')); });
  await x.changeConfig((c) => x.moveButton(c, 'a', 'p2', 'd'));
  assert.equal(names(x.now()), 'p1:bcn p2:ad');
  await x.changeConfig((c) => x.moveButton(c, 'b', 'p1', null));
  assert.equal(names(x.now()), 'p1:cnb p2:ad');
  assert.equal(await x.changeConfig((c) => x.moveButton(c, 'b', 'p1', null)), null, 'na stejné místo se nic neposílá');
  await x.other((c) => { c.pages[0].buttons = c.pages[0].buttons.filter((b) => b.id !== 'c'); });
  await x.changeConfig((c) => x.moveButton(c, 'n', 'p2', 'c'));
  assert.equal(names(x.now()), 'p1:b p2:adn');
});

test('smazané tlačítko i stránka jdou vrátit na svoje místo', async (t) => {
  const x = await tablet(t), backB = await x.removeButton('b');
  assert.equal(names(x.now()), 'p1:ac p2:d');
  await x.other((c) => { c.home.note = 'mezitím'; });
  await backB();
  assert.equal(names(x.now()), 'p1:abc p2:d');
  assert.equal(x.now().home.note, 'mezitím');
  await backB();
  assert.equal(names(x.now()), 'p1:abc p2:d', 'podruhé už nic');
  const backP = await x.removePage('p1');
  assert.equal(names(x.now()), 'p2:d');
  await backP();
  assert.equal(names(x.now()), 'p1:abc p2:d');
  assert.equal(await x.removeButton('neni'), undefined);
});

test('nastavení: posílá se jen to, co se změnilo', async (t) => {
  const x = await tablet(t), other = (body) => x.p.ask('PUT', '/api/settings', { cookie: x.cookie, body });
  x.S.settings = (await x.p.ask('GET', '/api/settings', { cookie: x.cookie })).json;
  await other({ theme: 'coral' });
  const before = await x.changeSettings({ ambient: 5 });
  assert.deepEqual(before, { ambient: 10 });
  assert.equal(x.S.settings.theme, 'coral');
  await x.changeSettings(before);
  assert.deepEqual([x.S.settings.ambient, x.S.settings.theme], [10, 'coral']);
  assert.equal((await other({ theme: 'nesmysl', ambient: 7 })).json.theme, 'music');
});
