'use strict';
const { hash } = require('./util.js');
const { readJson, writeJson } = require('./store.js');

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

function createSettings(file) {
  let settings = cleanSettings(readJson(file));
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
