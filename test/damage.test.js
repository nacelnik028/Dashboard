'use strict';
// A damaged file or a helper that went quiet must not cost the user anything, nor pretend that all is well.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startPanel, wait } = require('./lib/panel.js');

// Removed at the very end: a panel still writes into its folder while it is stopping.
const folders = [];
test.after(() => { for (const dir of folders) fs.rmSync(dir, { recursive: true, force: true }); });
function folder() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-'));
  folders.push(dir);
  fs.mkdirSync(path.join(dir, 'images'));
  return dir;
}
const picture = (dir, id) => { fs.writeFileSync(path.join(dir, 'images', id), 'x'); return id; };
const has = (dir, id) => fs.existsSync(path.join(dir, 'images', id));
const backups = (dir, name) => fs.readdirSync(dir).filter((f) => f.startsWith(`${name}.vadny-`));
const web = (id, more) => ({ id, label: id, type: 'url', url: 'https://example.com/', ...more });
const labels = (p) => p.app.config.get().pages.map((x) => x.buttons.map((b) => b.label));

test('jedno vadné tlačítko nevezme s sebou ostatní', async (t) => {
  const dir = folder(), pages = [{ id: 'p', name: 'A', buttons: [web('a'), { id: 'b', label: 'b', type: 'action', action: 'neznam' }, web('c')] }, { id: 'q', name: 'B', buttons: [web('d')] }];
  const p = await startPanel(t, { dir, files: { 'config.json': { home: { note: 'moje' }, pages } } });
  assert.deepEqual(labels(p), [['a', 'c'], ['d']]);
  assert.equal(p.app.config.get().home.note, 'moje');
  assert.equal(backups(dir, 'config').length, 1, 'původní soubor zůstane v záloze');
});

test('obrázky z vadného rozložení zůstanou i po dalším startu, nepoužité zmizí', async (t) => {
  const dir = folder(), mine = picture(dir, '0123456789abcdef.png'), unused = picture(dir, 'ffffffffffffffff.png');
  await startPanel(t, { dir, files: { 'config.json': `{"pages":[{"buttons":[{"image":"${mine}"}` } });
  await startPanel(t, { dir });
  assert.deepEqual([has(dir, mine), has(dir, unused)], [true, false]);
});

test('poškozené nastavení se zazálohuje a neukáže obsah zpráv', async (t) => {
  const dir = folder(), broken = '{"theme":"iris","notify":"off", ';
  const p = await startPanel(t, { dir, files: { 'settings.json': broken } }), { cookie } = await p.pair();
  assert.equal((await p.ask('GET', '/api/settings', { cookie })).json.notify, 'name');
  const [backup, ...more] = backups(dir, 'settings');
  assert.deepEqual([fs.readFileSync(path.join(dir, backup), 'utf8'), more], [broken, []]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).notify, 'name', 'platí i po dalším startu');
});

test('nastavení, které zrovna nejde přečíst, se nepřepíše', () => {
  const dir = folder();
  fs.mkdirSync(path.join(dir, 'settings.json')); // reading a folder fails the same way as a locked file
  const { createSettings } = require('../lib/settings.js');
  const s = createSettings(path.join(dir, 'settings.json'), () => {});
  assert.equal(s.get().notify, 'name');
  assert.ok(fs.statSync(path.join(dir, 'settings.json')).isDirectory());
});

test('bez uloženého nastavení platí to obvyklé', () => {
  const { createSettings } = require('../lib/settings.js');
  assert.equal(createSettings(path.join(os.tmpdir(), 'panel-nic', 'settings.json')).get().notify, 'full');
});

test('když pomocník mlčí, panel neukazuje starý stav a po návratu zase ukáže nový', async (t) => {
  let quiet = false;
  const now = { volume: 40, muted: 0, mic: 1, net: '[0,0]', media: { title: 'Píseň', key: 'k', playing: true } };
  const p = await startPanel(t, { silence: 1200, answers: { state: () => { if (quiet) throw new Error('helper-timeout'); return now; } } });
  const { cookie } = await p.pair(), state = async () => { const { silent, mic, volume, media } = (await p.ask('GET', '/api/state', { cookie })).json; return { silent, mic, volume, title: media?.title }; };
  const good = { silent: false, mic: 'muted', volume: 40, title: 'Píseň' };
  assert.deepEqual(await state(), good);
  quiet = true;
  await wait(3300);
  assert.deepEqual(await state(), { silent: true, mic: null, volume: null, title: undefined });
  quiet = false;
  await wait(1300);
  assert.deepEqual(await state(), good);
});
