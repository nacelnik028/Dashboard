'use strict';
// A backup has to come back whole, on this PC or on another one, and a bad file must not change anything.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { hash } = require('../lib/util.js');
const { startPanel } = require('./lib/panel.js');

const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n moje fotka')]), ID = hash(PNG).slice(0, 16) + '.png';
const CONFIG = { home: { note: 'moje' }, pages: [{ id: 'p', name: 'Hry', games: true, buttons: [{ id: 'a', label: 'Web', image: ID, type: 'url', url: 'https://example.com/' }] }] };
const SETTINGS = { theme: 'iris', notify: 'off', muted: [{ id: 'x', name: 'X' }] };

async function full(t) {
  const p = await startPanel(t, { files: { 'config.json': CONFIG, 'settings.json': SETTINGS } }), { cookie } = await p.pair();
  await p.ask('POST', '/api/image', { cookie, raw: PNG });
  return { ...p, cookie, backup: async () => (await p.ask('GET', '/api/backup', { cookie })).json };
}
async function empty(t) {
  const p = await startPanel(t), { cookie } = await p.pair();
  return { ...p, cookie, restore: (body) => p.ask('POST', '/api/restore', { cookie, body }), now: () => JSON.stringify([p.app.config.get(), fs.readFileSync(path.join(p.data, 'settings.json'), 'utf8'), fs.readdirSync(path.join(p.data, 'images'))]) };
}

test('záloha se na jiném PC obnoví celá', async (t) => {
  const a = await full(t), b = await empty(t), saved = await a.backup(), r = await b.restore(saved);
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(b.app.config.get(), a.app.config.get());
  assert.deepEqual([r.json.config, r.json.rev], [a.app.config.get(), b.app.config.rev()]);
  const settings = async (p) => (await p.ask('GET', '/api/settings', { cookie: p.cookie })).json;
  assert.deepEqual(await settings(b), await settings(a));
  assert.equal(r.json.settings.theme, 'iris');
  assert.deepEqual(fs.readFileSync(path.join(b.data, 'images', ID)), PNG);
});

test('v záloze není nic, čím by se dalo na PC dostat', async (t) => {
  const p = await full(t);
  fs.writeFileSync(path.join(p.data, 'discord.json'), '{"token":"tajemstvi"}');
  assert.deepEqual(Object.keys(await p.backup()).sort(), ['config', 'images', 'kind', 'saved', 'settings', 'version']);
  assert.equal((await p.ask('GET', '/api/backup')).status, 401);
});

test('vadná záloha nezmění vůbec nic', async (t) => {
  const good = await (await full(t)).backup(), p = await empty(t), before = p.now();
  const badButton = structuredClone(good);
  badButton.config.pages[0].buttons[0].type = 'neznam';
  const bad = [{}, { ...good, kind: 'jine' }, { ...good, version: 2 }, { ...good, config: null }, badButton, { ...good, settings: null }, { ...good, images: null },
    { ...good, images: { [ID]: Buffer.from('jiny obsah').toString('base64') } }, { ...good, images: { '../../server.js': PNG.toString('base64') } }, { ...good, images: { [ID]: 5 } }];
  for (const [i, b] of bad.entries()) { const r = await p.restore(b); assert.equal(r.status, 400, i + r.text); assert.ok(r.json.error, String(i)); assert.equal(p.now(), before, String(i)); }
});

test('projde i záloha s hodně obrázky', async (t) => {
  const good = await (await full(t)).backup(), p = await empty(t);
  for (let i = 0; i < 4; i++) { const pic = Buffer.concat([PNG, Buffer.alloc(1000000, i)]); good.images[hash(pic).slice(0, 16) + '.png'] = pic.toString('base64'); }
  assert.equal((await p.restore(good)).status, 200);
  assert.equal(fs.readdirSync(path.join(p.data, 'images')).length, 5);
});
