'use strict';
// Which tablets and browsers may use the panel. Each one can be disconnected on its own.
const crypto = require('node:crypto');
const { hash, uid, problem } = require('./util.js');
const { readJson, writeJson } = require('./store.js');

const DAY = 86400000;
const MOST = 10;
const KEEP = 30 * DAY; // a device that has not come for this long has to pair again

function deviceName(agent = '') {
  const browser = [['Edge', /Edg/], ['Opera', /OPR\//], ['Firefox', /Firefox\//], ['Chrome', /Chrom/], ['Safari', /Safari\//]].find(([, t]) => t.test(agent))?.[0] || 'Prohlížeč';
  const system = [['Androidu', /Android/], ['iOS', /iPhone|iPad/], ['Windows', /Windows/], ['macOS', /Mac OS/], ['Linuxu', /Linux|X11/]].find(([, t]) => t.test(agent))?.[0];
  return system ? `${browser} na ${system}` : browser;
}

function createDevices(file, { onPin = () => {}, now = Date.now } = {}) {
  // Pairings from the time when the connection was not encrypted were a plain list. They may have been overheard, so they end here.
  const saved = readJson(file);
  let list = Array.isArray(saved?.devices) ? saved.devices : [];
  let pin = '', wrong = 0, lockedUntil = 0, savedAt = now();
  const save = () => { savedAt = now(); writeJson(file, { devices: list }); };
  const newPin = () => { pin = String(crypto.randomInt(0, 1e6)).padStart(6, '0'); };
  const dropOld = () => { list = list.filter((d) => now() - d.seen < KEEP); };
  const oldest = () => list.reduce((a, b) => (b.seen < a.seen ? b : a));
  newPin();

  return {
    pin: () => pin,
    // `local` says the browser came over the PC's own unencrypted address; its key is good for nothing else.
    find(token, local) {
      dropOld();
      const key = token && hash(token), d = key && list.find((x) => x.hash === key && x.local === local);
      if (!d) return null;
      d.seen = now();
      if (now() - savedAt > 3600000) save();
      return d;
    },
    pair({ pin: typed, agent, local, replace }) {
      if (now() < lockedUntil) throw problem(429, 'Moc pokusů. Zkus to za minutu.');
      if (String(typed ?? '') !== pin) {
        if (++wrong >= 5) { wrong = 0; lockedUntil = now() + 60000; }
        throw problem(401, 'PIN nesedí. Najdeš ho v okně aplikace na PC.');
      }
      wrong = 0;
      dropOld();
      if (list.length >= MOST) {
        const o = oldest();
        if (replace !== o.id) throw problem(409, `Spárovaných zařízení je už ${MOST}.`, { full: { id: o.id, name: o.name, local: o.local, seen: o.seen } });
        list = list.filter((d) => d !== o);
      }
      const token = crypto.randomBytes(32).toString('hex');
      list.push({ id: uid(), hash: hash(token), name: deviceName(agent), local, added: now(), seen: now(), renewed: now() });
      save();
      return token;
    },
    // The browser forgets the key after a while, so a device in use gets it again every day.
    renew(d) {
      if (now() - d.renewed < DAY) return false;
      d.renewed = now();
      save();
      return true;
    },
    remove(id) {
      if (!list.some((d) => d.id === id)) throw problem(404, 'Tohle zařízení už spárované není.');
      list = list.filter((d) => d.id !== id);
      save();
      // Whoever used that device knows the PIN as well.
      newPin();
      onPin(pin);
    },
    list: () => { dropOld(); return list.map(({ id, name, local, added, seen }) => ({ id, name, local, added, seen })).sort((a, b) => b.seen - a.seen); },
    flush: () => { if (list.length) save(); },
  };
}

module.exports = { createDevices, deviceName, KEEP, MOST };
