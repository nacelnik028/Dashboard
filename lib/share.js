'use strict';
// Discord lets nobody choose from outside what to share. So its own choice opens out of sight on the PC, the panel reads
// what it offers, shows that in its own way and then presses the same thing there.
const { wait, until, problem } = require('./util.js');
const ui = require('./discord-ui.js');

const LOST = 'Discord se nejspíš změnil a výběr v něm nenajdu.';

function createShare({ ask, discord, onLost = () => {}, times = {} }) {
  const T = { offer: 9000, find: 6000, start: 8000, close: 1500, leave: 180000, settle: 250, ...times };
  let picking = null, offer = [], last = null;

  async function read() {
    // Discord describes its controls only to a program that asks the way a screen reader does; asked again when nothing was found.
    const seen = JSON.parse(await ask('controls', { wake: !last?.found }).catch(() => 'null') || 'null');
    if (!seen) return null;
    const rules = ui.readRules();
    last = { ...seen, rules, choice: ui.choice(seen.controls, seen.windows, rules) };
    last.found = !!last.choice || !!ui.shareButton(seen.controls, rules);
    return last;
  }
  const readChoice = async () => (await read())?.choice || null;
  const press = (c) => ask('press', { stamp: last.stamp, n: c.n }).catch(() => false);
  const sharing = () => discord.snapshot().sharing;

  async function close() {
    if (!picking) return;
    clearTimeout(picking);
    picking = null;
    offer = [];
    const open = await readChoice();
    if (open && await ask('clickat', ui.beside(open)).catch(() => false)) await wait(T.settle);
    await ask('pickclose');
  }

  async function open() {
    discord.mayShare();
    if (sharing()) throw new Error('Už sdílíš. Nejdřív sdílení vypni.');
    await close();
    last = null; // what Discord looked like the last time says nothing about now
    const mine = picking = setTimeout(() => close().catch(() => {}), T.leave);
    try {
      // Discord goes aside before it opens the choice, or it would flash on the PC.
      await ask('pickopen');
      let pressed = false, since = 0;
      const got = await until(T.offer, async () => {
        if (sharing() || picking !== mine) return { things: [] };
        const now = await read();
        if (now?.choice) {
          since ||= Date.now();
          return now.choice.things.length || Date.now() - since > 1500 ? now.choice : null;
        }
        if (!now) return null;
        const next = pressed ? ui.shareMenu(now.controls, now.rules) : ui.shareButton(now.controls, now.rules);
        if (next && await press(next)) pressed = true;
        return null;
      });
      if (picking !== mine) {
        const open = await readChoice();
        if (open) await ask('clickat', ui.beside(open)).catch(() => {});
        return { closed: true };
      }
      if (sharing()) { await close(); return { closed: true }; }
      if (!got) {
        if (!last) throw new Error('discord-hidden');
        onLost(ui.describe(last.controls));
        throw problem(400, LOST, { lost: true });
      }
      const screens = await ask('screens'), count = new Map(), windows = last.windows.slice();
      offer = Array.from({ length: screens }, (_, i) => ({ screen: i, name: screens > 1 ? `Obrazovka ${i + 1}` : 'Celá obrazovka' }));
      for (const { name } of got.things) {
        const nth = count.get(name) ?? 0, at = windows.findIndex((w) => w.title.trim() === name.trim());
        count.set(name, nth + 1);
        offer.push({ name, nth, window: at < 0 ? 0 : windows.splice(at, 1)[0].handle });
      }
      return { offer: offer.map((o, id) => ({ id, name: o.name, screen: o.screen !== undefined })) };
    } catch (e) {
      await close().catch(() => {});
      throw e;
    }
  }

  function offered(id) {
    if (!picking) throw new Error('Výběr už skončil. Ťukni znovu na Sdílet.');
    const o = offer[id];
    if (!o) throw new Error('Tohle už v nabídce není.');
    return o;
  }

  async function choose(id) {
    const o = offered(id);
    const windows = offer.filter((x) => x.screen === undefined).map((x) => x.name), screens = offer.length - windows.length;
    const wantTab = o.screen === undefined ? 0 : 1;
    let before = '', target = null;
    try {
      // Nothing is pressed until the right tab is open and its list stands still, or something else could get shared.
      await until(T.find, async () => {
        const now = await readChoice();
        if (!now) return false;
        if (now.tab !== wantTab) { before = ''; if (now.tabs[wantTab]) await press(now.tabs[wantTab]); await wait(T.settle); return false; }
        const names = now.things.map((t) => t.name), key = JSON.stringify(names), still = key === before;
        before = key;
        if (!still || !names.length) return false;
        if (wantTab === 0) target = now.things.filter((t) => t.name === o.name)[o.nth] || null;
        else if (names.length === screens && !names.some((n) => windows.includes(n))) target = now.things[o.screen];
        return true;
      });
      if (!target || !await press(target)) throw new Error('Tohle už Discord nenabízí. Otevři výběr znovu.');
      if (!await until(T.start, async () => sharing())) throw new Error('Discord sdílení nespustil. Zkus to ještě jednou.');
      // The choice closes by itself now; a click beside it could land on something else.
      await until(T.close, async () => !await readChoice());
    } finally {
      await close().catch(() => {});
    }
  }

  return {
    open,
    close,
    choose,
    async look(id) {
      const { screen = -1, window = 0 } = offered(id);
      return Buffer.from(await ask('look', { window, screen }), 'base64');
    },
    // When the choice cannot be read, the user can still finish it by hand on the PC.
    async show() { await close().catch(() => {}); await ask('discordshow'); },
    get busy() { return !!picking; },
  };
}

module.exports = { createShare };
