'use strict';
const { SNOWFLAKE, SOUND } = require('../config.js');
const { picture } = require('../http.js');

const OK = { ok: true };
const need = (test, message) => { if (!test) throw new Error(message); };

module.exports = ({ discord, pictures, share }) => ({
  'GET /api/avatar': async (c) => {
    const user = c.q('user'), hash = c.q('hash');
    if (!SNOWFLAKE.test(user) || !/^(a_)?[a-f0-9]{32}$/.test(hash) || !discord.hasAvatar(user, hash)) return null;
    return picture(await pictures.discordPic(`avatars/${user}/${hash}.png?size=128`), 'image/png', 86400);
  },
  'GET /api/emoji': async (c) => (SNOWFLAKE.test(c.q('id')) ? picture(await pictures.discordPic(`emojis/${c.q('id')}.webp?size=128`), 'image/webp', 604800) : null),

  'GET /api/discord/guilds': () => discord.guilds(),
  'GET /api/discord/channels': (c) => { need(SNOWFLAKE.test(c.q('guild')), 'Neznámý server.'); return discord.channels(c.q('guild')); },
  'GET /api/discord/people': (c) => discord.people(c.url.searchParams.has('ids') ? c.q('ids').split(',').filter((x) => SNOWFLAKE.test(x)).slice(0, 100) : null),
  'GET /api/discord/sounds': () => discord.sounds(),
  async 'POST /api/discord/sound'(c) {
    const { from, sound } = await c.body();
    need(SOUND.test(from) && SOUND.test(sound), 'Neznámý zvuk.');
    await discord.play(from, sound);
    return OK;
  },
  async 'POST /api/discord/join'(c) {
    const { channel } = await c.body();
    need(SNOWFLAKE.test(channel), 'Neznámý kanál.');
    await discord.join(channel);
    return OK;
  },
  async 'POST /api/discord/user'(c) {
    const { user, volume, silenced } = await c.body();
    need(volume === undefined || Number.isFinite(volume), 'Neplatná hlasitost.');
    await discord.setUser(String(user), { volume, silenced: silenced === undefined ? undefined : !!silenced });
    return OK;
  },
  async 'POST /api/discord/setup'(c) { discord.setup(String((await c.body()).clientId ?? '')); return OK; },
  'POST /api/discord/authorize': () => { discord.authorize(); return OK; },

  'POST /api/discord/pick': () => share.open(),
  'GET /api/discord/pick/look': async (c) => picture(await share.look(Number(c.q('id'))), 'image/jpeg'),
  async 'POST /api/discord/pick/choose'(c) { await share.choose((await c.body()).id); return OK; },
  async 'POST /api/discord/pick/close'() { await share.close(); return OK; },
  async 'POST /api/discord/pick/show'() { await share.show(); return OK; },
});
