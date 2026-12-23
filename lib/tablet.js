'use strict';
// The tablet's own system reports its battery and version, because its browser would not tell.
const crypto = require('node:crypto');
const fs = require('node:fs');

function createTablets(script) {
  const tablets = new Map();
  let readAt = 0, version = '';
  // Fingerprint of the script on the disk, reread at most every two seconds.
  function newest() {
    if (Date.now() - readAt > 2000) {
      readAt = Date.now();
      try { version = crypto.createHash('sha256').update(fs.readFileSync(script)).digest('hex').slice(0, 12); } catch { /* mid-copy: keep the last one */ }
    }
    return version;
  }
  return {
    note(ip, body) {
      const battery = Math.round(Number(body.battery));
      if (!(battery >= 0 && battery <= 100)) throw new Error('Neplatný stav baterie.');
      tablets.delete(ip);
      if (tablets.size >= 10) tablets.delete(tablets.keys().next().value);
      tablets.set(ip, { battery, charging: body.charging === true, version: /^[a-f0-9]{12}$/.test(body.version) ? body.version : '', at: Date.now() });
    },
    // The one that asks, or else the one heard of last.
    of(ip) {
      const fresh = [...tablets].filter(([, t]) => Date.now() - t.at < 90000);
      const t = (fresh.find(([a]) => a === ip) || fresh.at(-1))?.[1];
      return t ? { battery: t.battery, charging: t.charging, current: t.version ? t.version === newest() : null } : null;
    },
  };
}

module.exports = { createTablets };
