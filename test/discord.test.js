'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ui = require('../lib/discord-ui.js');
const { createShare } = require('../lib/share.js');

const rules = ui.readRules();
let n = 0;
const c = (kind, name, cls, x, y, w = 40, h = 40, more = {}) => ({ n: n++, kind, name, class: cls, id: '', x, y, w, h, enabled: true, selected: false, ...more });
// The call buttons as Discord has them now: no names, one of them is not stretched.
const call = (cls = 'buttonColor_e2 ') => [c('button', '', cls + 'fullWidth_a1', 80, 700), c('button', '', cls, 130, 700), c('button', '', cls + 'fullWidth_a1', 180, 700), c('button', '', cls + 'fullWidth_a1', 230, 700)];
const rest = () => [c('button', 'Nastavení', 'btn_1', 20, 740), c('button', 'obecny', 'link_2', 20, 300, 200, 34), c('button', 'Přihlásit', 'btn_1', 300, 740, 90)];
const WINDOWS = [{ title: 'Hra', handle: 11 }, { title: 'Poznámky', handle: 12 }, { title: 'Poznámky', handle: 13 }, { title: 'Discord', handle: 14 }];
function dialog(tab, names, old = true) {
  const tabs = ['Aplikace', 'Celá obrazovka', 'Zařízení'].map((t, i) => c('tab', t, old ? `segmentedControlOption_9f${i === tab ? ' pillItemSelected_9f' : ''}` : 'x' + i, 300 + i * 130, 200, 120, 36, { selected: i === tab }));
  return [...rest(), ...tabs, ...names.map((t, i) => c('button', t, old ? 'source_77' : 'y7', 300 + (i % 2) * 220, 260 + Math.floor(i / 2) * 170, 200, 150))];
}

test('tlačítko Sdílet: podle názvu, jinak podle místa v řadě, nikdy odhadem', () => {
  assert.equal(ui.shareButton([...rest(), ...call()], rules).x, 130);
  assert.equal(ui.shareButton([...rest(), c('button', 'Sdilet Obrazovku', 'novy_1', 500, 10)], rules).x, 500, 'nový vzhled se známým názvem');
  assert.equal(ui.shareButton(rest(), rules), null);
  assert.equal(ui.shareButton([...rest(), ...call('novaTrida_1 ')], rules), null, 'neznámý vzhled: vedle je kamera, nehádat');
  assert.equal(ui.shareButton(call().slice(1), rules), null, 'jiné pořadí v řadě');
  assert.equal(ui.shareButton([...call(), ...call().map((b) => ({ ...b, y: 100 }))], rules), null);
  const off = call(); off[1].enabled = false;
  assert.equal(ui.shareButton(off, rules), null);
});

test('výběr: pozná se podle tříd, a když se změní, podle tvaru a názvů oken', () => {
  for (const old of [true, false]) {
    const view = ui.choice(dialog(0, ['Hra', 'Poznámky'], old), WINDOWS, rules);
    assert.deepEqual([view.tab, view.tabs.length, view.things.map((t) => t.name)], [0, 3, ['Hra', 'Poznámky']], 'staré třídy: ' + old);
  }
  assert.equal(ui.choice(dialog(1, ['Screen 1']), WINDOWS, rules).tab, 1);
  assert.equal(ui.choice([...rest(), ...call()], WINDOWS, rules), null);
  assert.equal(ui.choice(dialog(0, ['Kamarád', 'Server'], false), WINDOWS, rules), null, 'podobné okno bez názvů otevřených oken');
});

test('hlášení o neznámém okně neobsahuje jména', () => {
  const text = JSON.stringify(ui.describe([c('button', 'Tajný Kamarád', 'a_1', 1, 2)]));
  assert.ok(!text.includes('Tajný'));
  assert.match(text, /"named":true/);
});

// Discord on the PC as the panel sees it: what is shown, and what a press does to it.
function pc({ changed = false, watching = false, screens = 1 } = {}) {
  const d = { view: 'call', tab: 0, sharing: false, log: [], stamp: 0, shown: [], list: { 0: ['Hra', 'Poznámky', 'Poznámky'], 1: ['Obrazovka A', 'Obrazovka B'].slice(0, screens) } };
  const ask = async (cmd, args) => {
    if (cmd === 'controls') {
      d.shown = d.view === 'choice' ? dialog(d.tab, d.list[d.tab]) : [...rest(), ...(changed ? [] : call()), ...(d.view === 'menu' ? [c('menu', '', 'item_1', 100, 600, 200, 30, { id: 'manage-streams-share-your-screen' })] : [])];
      return JSON.stringify({ stamp: ++d.stamp, windows: WINDOWS, controls: d.shown });
    }
    if (cmd === 'press') {
      if (args.stamp !== d.stamp) return false;
      const e = d.shown.find((x) => x.n === args.n);
      d.log.push(e.name || e.id || e.class.split(' ')[0]);
      if (e.class.startsWith('buttonColor_')) d.view = watching ? 'menu' : 'choice';
      else if (e.kind === 'menu') d.view = 'choice';
      else if (e.kind === 'tab') d.tab = d.shown.filter((x) => x.kind === 'tab').indexOf(e);
      else if (e.class.startsWith('source_')) { d.sharing = true; d.view = 'call'; d.nth = d.shown.filter((x) => x.class.startsWith('source_')).indexOf(e); }
      return true;
    }
    if (cmd === 'clickat') { d.log.push('vedle'); d.view = 'call'; return true; }
    if (cmd === 'screens') return screens;
    d.log.push(cmd);
    return cmd === 'look' ? Buffer.from(JSON.stringify(args)).toString('base64') : true;
  };
  d.discord = { mayShare() {}, snapshot: () => ({ sharing: d.sharing }), toggleShare: () => assert.fail('sdílení se nesmí zapnout bez výběru') };
  d.lost = [];
  d.share = createShare({ ask, discord: d.discord, onLost: (x) => d.lost.push(x), times: { offer: 900, find: 1500, start: 600, close: 300, settle: 5 } });
  return d;
}

test('sdílení: nabídka na tabletu a sdílí se přesně to vybrané', async () => {
  const d = pc({ watching: true }), { offer } = await d.share.open();
  assert.deepEqual(offer.map((o) => o.name), ['Celá obrazovka', 'Hra', 'Poznámky', 'Poznámky']);
  assert.equal(JSON.parse((await d.share.look(3)).toString()).window, 13, 'druhé okno stejného jména má svůj náhled');
  await d.share.choose(3);
  assert.deepEqual([d.sharing, d.nth, d.share.busy], [true, 2, false]);
  assert.equal(d.log.at(-1), 'pickclose');
  assert.ok(!d.log.includes('vedle'), 'po spuštění se už nikam neklikne');
});

test('sdílení celé obrazovky přepne na správnou záložku', async () => {
  const d = pc({ screens: 2 }), { offer } = await d.share.open();
  assert.deepEqual(offer.slice(0, 2).map((o) => o.name), ['Obrazovka 1', 'Obrazovka 2']);
  await d.share.choose(1);
  assert.deepEqual([d.sharing, d.tab, d.nth], [true, 1, 1]);
});

test('okno mezitím zmizelo: nesdílí se nic a výběr se zavře', async () => {
  const d = pc();
  await d.share.open();
  d.list[0] = ['Poznámky'];
  await assert.rejects(d.share.choose(1), /už Discord nenabízí/);
  assert.equal(d.sharing, false);
  assert.deepEqual(d.log.slice(-2), ['vedle', 'pickclose']);
});

test('Discord se změnil: nic se nezmáčkne, panel to řekne a uloží popis bez jmen', async () => {
  const d = pc({ changed: true });
  await assert.rejects(d.share.open(), (e) => e.more.lost && /změnil/.test(e.message));
  assert.deepEqual(d.log, ['pickopen', 'pickclose']);
  assert.equal(d.lost.length, 1);
  assert.ok(!JSON.stringify(d.lost).includes('Přihlásit'));
  await d.share.show();
  assert.equal(d.log.at(-1), 'discordshow');
});
