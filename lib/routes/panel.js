'use strict';
// How the panel looks: buttons, settings, pictures and the devices that may use it.
const { imageType } = require('../stats.js');
const { picture, readRaw } = require('../http.js');
const { problem } = require('../util.js');
const { makeBackup, restoreBackup } = require('../backup.js');

const DAY = 86400;

module.exports = ({ config, settings, weather, pictures, notices, devices, only, checkStreams }) => ({
  'GET /api/config': () => config.view(),
  async 'PUT /api/config'(c) { const { rev, config: next } = await c.body(); return config.save(next, rev); },

  'GET /api/settings': () => settings.get(),
  async 'PUT /api/settings'(c) {
    const next = settings.change(await c.body());
    await notices.settingsChanged();
    return next;
  },
  'GET /api/backup': () => makeBackup({ config, settings, pictures }),
  async 'POST /api/restore'(c) {
    // The pictures of a full layout make it much bigger than any other request.
    const all = restoreBackup(await c.body(200000000), { config, settings, pictures });
    await notices.settingsChanged();
    return all;
  },
  'GET /api/weather': () => weather.forecast(settings.get().city),
  'GET /api/cities': (c) => { const q = c.q('q').trim().slice(0, 60); return q.length < 2 ? [] : weather.cities(q); },

  'GET /api/devices': (c) => devices.list().map((d) => ({ ...d, me: d.id === c.device.id })),
  async 'POST /api/devices/remove'(c) {
    devices.remove((await c.body()).id);
    return { ok: true };
  },

  // The only device that may connect. It is changed on the PC alone, otherwise a tablet could let another one in.
  'GET /api/only': async (c) => ({ mac: only.get(), here: only.here(c.req.socket), yours: await only.mac(c.req.socket) }),
  async 'PUT /api/only'(c) {
    if (!only.here(c.req.socket)) throw problem(403, 'Tohle jde změnit jen na PC.');
    const mac = only.set((await c.body()).mac);
    await checkStreams();
    return { mac };
  },

  'GET /api/apps': () => pictures.loadApps(),
  'GET /api/icon': async (c) => (pictures.knownApp(c.q('app')) ? picture(await pictures.icon(c.q('app')), 'image/png', DAY) : null),
  async 'GET /api/cover'(c) { const data = await pictures.cover(c.q('app')); return data && picture(data, 'image/jpeg', DAY); },
  'GET /api/image': (c) => { const data = pictures.image(c.q('id')); return data && picture(data, imageType(data), 365 * DAY); },
  'POST /api/image': async (c) => ({ id: pictures.saveImage(await readRaw(c.req, 3000000)) }),

  'GET /api/notices/apps': () => ({ access: notices.access(), apps: notices.apps() }),
  'GET /api/notices/icon': async (c) => (notices.apps().some((a) => a.id === c.q('app')) ? picture(await pictures.icon(c.q('app')), 'image/png', DAY) : null),
});
