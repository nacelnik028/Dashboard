'use strict';
const fs = require('node:fs');
const { hash } = require('./util.js');
const { writeJson, setAside } = require('./store.js');

const THEMES = ['music', 'sky', 'coral', 'honey', 'sage', 'lagoon', 'iris', 'rose', 'graphite'];
function cleanSettings(s) {
  const c = s?.city, lat = Number(c?.lat), lon = Number(c?.lon);
  return {
    theme: THEMES.includes(s?.theme) ? s.theme : 'music',
    ambient: [0, 3, 5, 10, 20, 30].includes(s?.ambient) ? s.ambient : 10,
    keyboard: ['auto', 'on', 'off'].includes(s?.keyboard) ? s.keyboard : 'auto',
    notify: ['full', 'name', 'off'].includes(s?.notify) ? s.notify : 'full',
    muted: (Array.isArray(s?.muted) ? s.muted : []).filter((a) => typeof a?.id === 'string' && a.id).slice(0, 100)
      .map((a) => ({ id: a.id.slice(0, 300), name: String(a.name ?? '').slice(0, 60) })),
    city: c && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { name: String(c.name ?? '').trim().slice(0, 40), lat, lon } : null,
  };
}

// Without a file the usual settings apply. A damaged one may have hidden the text of messages, so that stays hidden.
function load(file, log) {
  if (!fs.existsSync(file)) return cleanSettings(null);
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('není v něm nastavení');
    return cleanSettings(saved);
  } catch (e) {
    const usual = cleanSettings({ notify: 'name' });
    let note = 'Soubor nechávám, jak je.';
    // Without a backup nothing is written over it: it may only be locked for a moment.
    try { note = `Záloha: ${setAside(file)}`; writeJson(file, usual); } catch { /* the next start tries again */ }
    log(`Nastavení panelu nešlo načíst (${e.message}), platí výchozí. ${note}`);
    return usual;
  }
}

function createSettings(file, log = console.error) {
  let settings = load(file, log);
  return {
    get: () => settings,
    rev: () => hash(JSON.stringify(settings)).slice(0, 12),
    // Only what really changed is sent, so two devices never overwrite each other's settings.
    change(patch) {
      const next = cleanSettings({ ...settings, ...patch });
      writeJson(file, next);
      return (settings = next);
    },
  };
}

module.exports = { THEMES, cleanSettings, createSettings };
