'use strict';
// What the PC is doing and how it is controlled.
const { parseKeys } = require('../config.js');
const { hash, clamp, atMost } = require('../util.js');
const { picture } = require('../http.js');

const OK = { ok: true };
const percent = (v) => Math.round(clamp(v, 0, 100));
const need = (test, message) => { if (!test) throw new Error(message); };

module.exports = ({ ask, stats, config, settings, tablets, pictures, buttons, windows, git, mouse, screens, build }) => {
  // ---------- Mixer ----------
  const programs = new Map([['system', 'system']]);
  async function mixer() {
    const m = JSON.parse(await ask('mixer'));
    m.apps = m.apps.map(({ path: file, ...a }) => {
      const id = file === 'system' ? file : hash(file).slice(0, 16);
      programs.set(id, file);
      return { id, ...a, name: a.name || 'Zvuky Windows' };
    });
    return m;
  }
  function program(id) {
    const file = programs.get(id);
    need(file, 'Tahle aplikace už nehraje.');
    return file;
  }
  // The panel sees the result of a press at once, not with the next regular reading.
  // When Windows is busy or falling asleep, the answer does not wait for that.
  const andLook = async () => { await atMost(1500, stats.look()); return OK; };

  return {
    'GET /api/state': (c) => ({ ...stats.state, running: windows.running(), show: windows.show(), tablet: tablets.of(c.from), screens: screens(), build, rev: config.rev(), srev: settings.rev() }),
    'GET /api/history': () => stats.past,
    'GET /api/top': async () => JSON.parse(await ask('top')),
    'GET /api/drives': async () => JSON.parse(await ask('drives')),
    'GET /api/git': () => git.look(),
    'GET /api/art': () => { const art = stats.art(); return art && picture(art.data, art.type); },

    'GET /api/mixer': mixer,
    async 'POST /api/mixer'(c) {
      const { id, volume, muted } = await c.body();
      need(volume === undefined || Number.isFinite(volume), 'Neplatná hlasitost.');
      await ask('appvol', { path: program(id), volume: volume === undefined ? -1 : percent(volume), mute: muted === undefined ? -1 : muted ? 1 : 0 });
      return OK;
    },
    async 'GET /api/mixer/icon'(c) {
      const file = program(c.q('id'));
      return file === 'system' ? null : picture(await pictures.icon(file, 'fileicon'), 'image/png', 86400);
    },
    async 'POST /api/output'(c) {
      const { device } = await c.body();
      need(JSON.parse(await ask('mixer')).outputs.some((o) => o.id === device), 'Tenhle výstup už není připojený.');
      await ask('output', { device });
      return andLook();
    },
    async 'POST /api/volume'(c) {
      const v = Number((await c.body()).value);
      need(Number.isFinite(v), 'Neplatná hlasitost.');
      await ask('volume', { value: percent(v) });
      return OK;
    },
    async 'POST /api/seek'(c) {
      const position = Number((await c.body()).position);
      need(position >= 0 && position < 86400, 'Neplatná pozice.');
      await ask('seek', { position });
      return andLook();
    },

    async 'POST /api/mouse'(c) { await mouse.act(await c.body(), c.device.id); return OK; },
    async 'POST /api/type'(c) {
      const text = String((await c.body()).text ?? '').slice(0, 1000);
      if (text) await ask('type', { text }, 30000);
      return OK;
    },
    async 'POST /api/keys'(c) {
      const vks = parseKeys((await c.body()).keys);
      need(vks, 'Tuhle klávesu neznám.');
      await ask('keys', { vks });
      return OK;
    },
    async 'POST /api/press'(c) {
      const { id, how } = await c.body(), b = config.find(id);
      need(b, 'Tohle tlačítko už neexistuje.');
      need(how === undefined || (b.type === 'app' && ['new', 'close'].includes(how)), 'Neplatný požadavek.');
      await buttons.press(b, how);
      return andLook();
    },
    async 'POST /api/action'(c) {
      const { action } = await c.body();
      need(Object.hasOwn(buttons.ACTIONS, action), 'Neznámá akce.');
      await buttons.act(action);
      return andLook();
    },
    // The timer rings here when the tablet's browser is not allowed to make a sound.
    async 'POST /api/chime'() { await ask('chime'); return OK; },
  };
};
