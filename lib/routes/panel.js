'use strict';
// How the panel looks: buttons, settings, pictures and the devices that may use it.
const { imageType } = require('../stats.js');
const { picture, readRaw } = require('../http.js');

const DAY = 86400;

module.exports = ({ config, settings, weather, pictures, notices, devices, disconnect }) => ({
  'GET /api/config': () => config.view(),
  async 'PUT /api/config'(c) { const { rev, config: next } = await c.body(); return config.save(next, rev); },

  'GET /api/settings': () => settings.get(),
  async 'PUT /api/settings'(c) {
    const next = settings.change(await c.body());
    await notices.settingsChanged();
    return next;
  },
  'GET /api/weather': () => weather.forecast(settings.get().city),
  'GET /api/cities': (c) => { const q = c.q('q').trim().slice(0, 60); return q.length < 2 ? [] : weather.cities(q); },

  'GET /api/devices': (c) => devices.list().map((d) => ({ ...d, me: d.id === c.device.id })),
  async 'POST /api/devices/remove'(c) {
    const { id } = await c.body();
    devices.remove(id);
    disconnect(id);
    return { ok: true };
  },

  'GET /api/apps': () => pictures.loadApps(),
  'GET /api/icon': async (c) => (pictures.knownApp(c.q('app')) ? picture(await pictures.icon(c.q('app')), 'image/png', DAY) : null),
  async 'GET /api/cover'(c) { const data = await pictures.cover(c.q('app')); return data && picture(data, 'image/jpeg', DAY); },
  'GET /api/image': (c) => { const data = pictures.image(c.q('id')); return data && picture(data, imageType(data), 365 * DAY); },
  'POST /api/image': async (c) => ({ id: pictures.saveImage(await readRaw(c.req, 3000000)) }),

  'GET /api/notices/apps': () => ({ access: notices.access(), apps: notices.apps() }),
  'GET /api/notices/icon': async (c) => (notices.apps().some((a) => a.id === c.q('app')) ? picture(await pictures.icon(c.q('app')), 'image/png', DAY) : null),
});
