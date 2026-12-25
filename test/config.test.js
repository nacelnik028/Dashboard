'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseKeys, cleanButton, cleanConfig, defaultConfig, codePage, ACTION_IDS } = require('../lib/config.js');

const url = (label, id) => ({ ...(id ? { id } : {}), label, type: 'url', url: 'https://example.com' });

test('zkratky: známé projdou, neznámé a prázdné ne', () => {
  assert.deepEqual(parseKeys('Ctrl+Shift+M'), [0x11, 0x10, 0x4D]);
  assert.deepEqual(parseKeys(' f11 '), [0x7A]);
  for (const bad of ['', '+', 'Ctrl+Něco', 'constructor', '__proto__', 'a+b+c+d+e+f']) assert.equal(parseKeys(bad), null, bad);
});

test('tlačítko: každý druh si nechá jen to, co k němu patří', () => {
  assert.deepEqual(cleanButton({ id: 'a1', label: ' Web ', type: 'url', url: 'https://example.com', keys: 'Ctrl+C', hack: 1 }), { id: 'a1', label: 'Web', type: 'url', url: 'https://example.com/' });
  for (const action of ACTION_IDS) assert.equal(cleanButton({ label: 'x', type: 'action', action }).action, action);
  const bad = [{ type: 'url', url: 'javascript:alert(1)' }, { type: 'url', url: 'file:///C:/' }, { type: 'keys', keys: 'Hyper+X' }, { type: 'action', action: 'toString' }, { type: 'constructor' }, { type: 'text', text: ' ' }, { type: 'series', steps: [{ wait: 2 }] }, { type: 'voice', channel: '1', guild: '2' }, {}];
  for (const b of bad) assert.throws(() => cleanButton({ label: 'x', ...b }), JSON.stringify(b));
  assert.throws(() => cleanButton(url('')), /název/);
  assert.equal(cleanButton({ ...url('x'), image: '../../tajne.png' }).image, undefined);
});

test('rozložení: chybějící a opakovaná id dostanou nová', () => {
  const c = cleanConfig({ pages: [{ name: 'A', buttons: [url('1'), url('2', 'same'), url('3', 'same')] }, { name: 'B', buttons: [url('4', 'same')] }] });
  const ids = c.pages.flatMap((p) => [p.id, ...p.buttons.map((b) => b.id)]);
  assert.ok(ids.every((id) => typeof id === 'string' && /^[\w-]+$/.test(id) && id !== 'undefined'), ids.join());
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(c.pages[0].buttons[1].id, 'same');
  assert.equal(JSON.stringify(cleanConfig(c)), JSON.stringify(c), 'druhé čištění už nic nemění');
});

test('rozložení: prázdné a přehnané se odmítne', () => {
  assert.throws(() => cleanConfig({ pages: [] }));
  assert.throws(() => cleanConfig({ pages: Array(13).fill({ buttons: [] }) }));
  assert.throws(() => cleanConfig({ pages: [{ buttons: Array(61).fill(url('x')) }] }));
  assert.ok(defaultConfig([]).pages[0].buttons.length > 0);
});

test('stránka si pamatuje, u kterých aplikací se má otevřít', () => {
  const page = (more) => cleanConfig({ pages: [{ id: 'p', name: 'A', buttons: [], ...more }] }).pages[0], app = { id: 'VSCode', name: 'Visual Studio Code' };
  assert.deepEqual(page({ apps: [app, { ...app, name: 'podruhé' }, { id: '' }, null, 'x'], games: true }), { id: 'p', name: 'A', apps: [app], games: true, buttons: [] });
  assert.deepEqual(page({ apps: [], games: 'ano' }), { id: 'p', name: 'A', buttons: [] });
  assert.equal(page({ git: true }).git, true);
  assert.equal('git' in page({ git: 'ano' }), false);
  assert.equal(page({ apps: Array.from({ length: 30 }, (_, i) => ({ id: 'a' + i, name: 'x' })) }).apps.length, 20);
});

test('stránka pro VS Code: git, vlastní aplikace a zkratky, které jdou zmáčknout', () => {
  const code = { id: 'Microsoft.VisualStudioCode', name: 'Visual Studio Code' }, [p] = cleanConfig({ pages: [codePage(code)] }).pages;
  assert.deepEqual([p.name, p.git, p.apps], ['VS Code', true, [code]]);
  assert.equal(p.buttons.length, 12);
  assert.ok(p.buttons.every((b) => b.type === 'keys' && parseKeys(b.keys)));
  assert.equal(new Set(p.buttons.map((b) => b.keys)).size, 12);
  assert.ok(defaultConfig([code]).pages.some((x) => x.git), 'nový panel ji má, když je VS Code na PC');
  assert.ok(!defaultConfig([]).pages.some((x) => x.git));
});
