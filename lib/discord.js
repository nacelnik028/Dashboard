'use strict';
// Controls the Discord desktop app over its official local RPC pipe, using the user's own Discord application.
const net = require('node:net');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { writeJson } = require('./store.js');

const SCOPES = ['identify', 'rpc', 'rpc.voice.read', 'rpc.voice.write'];
// The camera and screen sharing have rights of their own; without them the rest still works.
const CAMERA = ['rpc.video.read', 'rpc.video.write'], SHARE = ['rpc.screenshare.read', 'rpc.screenshare.write'];
const REDIRECT = 'http://localhost';
const TOKEN_URL = 'https://discord.com/api/oauth2/token';
const DAY = 86400000;
const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };
const CHANNEL_EVENTS = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP'];

function createDiscord({ file, onChange }) {
  // saved: clientId, access, refresh, expires, recent
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* not set up yet */ }

  // status: setup | offline | connecting | authorize | waiting | ready
  let status = saved.clientId ? 'connecting' : 'setup';
  let error = '';
  let me = null, mute = false, deaf = false, channel = null;
  let scopes = [], camera = false, sharing = false, asking = false, keep = null;
  let sock = null, retry = null, generation = 0, wantAuth = false, stopped = false;
  const pending = new Map();

  function save() {
    writeJson(file, saved);
  }

  // ---------- Publishing ----------
  let queued = null;
  function changed() {
    queued ??= setTimeout(() => { queued = null; onChange(snapshot()); }, 30);
  }
  function set(next, message = '') { status = next; error = message; changed(); }
  const may = (list) => list.every((s) => scopes.includes(s));
  function snapshot() {
    return {
      status, error, clientId: saved.clientId || '', me, mute: mute || deaf, deaf, recent: saved.recent || [],
      camera, sharing, asking, extras: may(CAMERA) && may(SHARE),
      channel: channel && { id: channel.id, name: channel.name, guild: channel.guild, guildId: channel.guildId, members: [...channel.members.values()] },
    };
  }

  // ---------- Pipe ----------
  function openPipe(n = 0) {
    return new Promise((resolve) => {
      if (n > 9) return resolve(null);
      const s = net.connect(`\\\\?\\pipe\\discord-ipc-${n}`);
      s.once('connect', () => { s.removeAllListeners('error'); resolve(s); });
      s.once('error', () => resolve(openPipe(n + 1)));
    });
  }

  function write(op, body, s = sock) {
    const data = Buffer.from(JSON.stringify(body));
    const head = Buffer.alloc(8);
    head.writeUInt32LE(op, 0);
    head.writeUInt32LE(data.length, 4);
    s.write(Buffer.concat([head, data]));
  }

  // Cuts the stream into messages. `open` says whether anybody still listens.
  function listen(s, open, each) {
    let buf = Buffer.alloc(0);
    s.on('error', () => {});
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (open() && buf.length >= 8) {
        const op = buf.readUInt32LE(0), len = buf.readUInt32LE(4);
        if (len > 16 * 1024 * 1024) return s.destroy();
        if (buf.length < 8 + len) return;
        let msg = null;
        try { msg = JSON.parse(buf.toString('utf8', 8, 8 + len)); } catch { /* ignore a broken frame */ }
        buf = buf.subarray(8 + len);
        // Parts of this are not in Discord's official guide; a message of another shape must not take the whole panel down.
        if (msg) try { each(op, msg); } catch (e) { console.error('Discord poslal něco nečekaného:', e.message); }
      }
    });
  }

  function again(ms) {
    clearTimeout(retry);
    if (!stopped) retry = setTimeout(connect, ms);
  }

  function drop() {
    const s = sock;
    sock = null;
    generation++;
    subscribed = null;
    channel = null;
    camera = sharing = false;
    s?.destroy();
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('discord-off')); }
    pending.clear();
  }

  async function connect() {
    clearTimeout(retry);
    if (stopped) return;
    drop();
    if (!saved.clientId) return set('setup');
    const mine = generation;
    const s = await openPipe();
    if (mine !== generation || stopped) { s?.destroy(); return; }
    if (!s) { set('offline'); return again(5000); }

    listen(s, () => sock === s, receive);
    use(s);
    write(OP.HANDSHAKE, { v: 1, client_id: saved.clientId });
  }

  // Discord lets a program connect only a few times a minute and keeps further tries waiting,
  // so until it answers nothing may look ready.
  function use(s) {
    sock = s;
    set('connecting');
    s.on('close', () => {
      if (sock !== s) return;
      drop();
      keep = null;
      set('offline');
      again(3000);
    });
  }

  function receive(op, msg) {
    if (op === OP.PING) return write(OP.PONG, msg);
    if (op === OP.CLOSE) {
      drop();
      if (msg.code === 4000) return set('setup', 'Tohle Application ID Discord nezná. Zkontroluj, že je celé.');
      set('offline', msg.message || '');
      return again(15000);
    }
    if (op !== OP.FRAME) return;
    const p = msg.nonce && pending.get(msg.nonce);
    if (p) {
      pending.delete(msg.nonce);
      clearTimeout(p.timer);
      if (msg.evt === 'ERROR') p.reject(Object.assign(new Error(msg.data?.message || 'Discord to odmítl.'), { code: msg.data?.code }));
      else p.resolve(msg.data);
    } else if (msg.cmd === 'DISPATCH') dispatch(msg.evt, msg.data || {});
  }

  function call(cmd, args = {}, { evt, timeout = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      if (!sock) return reject(new Error('discord-off'));
      const nonce = crypto.randomUUID();
      const timer = setTimeout(() => { pending.delete(nonce); reject(new Error('discord-timeout')); }, timeout);
      pending.set(nonce, { resolve, reject, timer });
      write(OP.FRAME, { cmd, args, nonce, ...(evt ? { evt } : {}) });
    });
  }

  // ---------- Sign-in ----------
  async function token(params) {
    const mine = saved;
    let res;
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST', body: new URLSearchParams({ client_id: saved.clientId, ...params }), signal: AbortSignal.timeout(15000),
      });
    } catch { throw Object.assign(new Error('PC se nemůže spojit s Discordem na internetu.'), { network: true }); }
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.access_token) {
      throw Object.assign(new Error(d.error_description || d.error || `Discord vrátil chybu ${res.status}.`), { network: res.status >= 500 || res.status === 429 });
    }
    // Another Application ID was entered meanwhile; this login does not belong to it.
    if (mine !== saved) throw new Error('discord-off');
    Object.assign(saved, { access: d.access_token, refresh: d.refresh_token, expires: Date.now() + d.expires_in * 1000 });
    save();
  }
  const renew = () => {
    if (!saved.refresh) throw new Error('expired');
    return token({ grant_type: 'refresh_token', refresh_token: saved.refresh });
  };
  async function authenticate() {
    const d = await call('AUTHENTICATE', { access_token: saved.access });
    me = d.user?.id || null;
    scopes = d.scopes || [];
  }

  async function login() {
    const mine = generation;
    try {
      if (saved.access && saved.expires - Date.now() < 2 * DAY) {
        // An early renewal may fail while the current token still works.
        try { await renew(); } catch (e) { if (saved.expires <= Date.now()) throw e; }
      }
      if (!saved.access) throw new Error('');
      try { await authenticate(); } catch (e) {
        if (e.message.startsWith('discord-')) throw e;
        await renew();
        await authenticate();
      }
    } catch (e) {
      if (mine !== generation) return;
      if (e.network || e.message === 'discord-timeout') { set('connecting', e.network ? e.message : ''); return again(20000); }
      if (wantAuth) return authorize();
      return set('authorize', saved.access ? 'Propojení vypršelo, potvrď ho znovu.' : '');
    }
    if (mine === generation) await begin();
  }

  async function authorize() {
    wantAuth = false;
    if (!sock) throw new Error('discord-off');
    if (status === 'waiting') return;
    const mine = generation;
    set('waiting');
    try {
      const send = (args) => call('AUTHORIZE', args, { timeout: ASK_TIME });
      await consent(send, [...SCOPES, ...CAMERA, ...SHARE]).catch((e) => { if (!unknownScope(e)) throw e; return consent(send, SCOPES); });
      await authenticate();
    } catch (e) {
      if (mine !== generation) return;
      return set('authorize', refusal(e));
    }
    if (mine === generation) await begin();
  }

  const ASK_TIME = 300000;
  const unknownScope = (e) => /invalid_scope/i.test(e.message);
  const refusal = (e) => (e.message === 'discord-timeout' ? 'Potvrzení v Discordu vypršelo.'
    : /access_denied/i.test(e.message) ? 'V Discordu jsi to nepotvrdil.' : e.message === 'discord-off' ? 'Discord na PC neběží.' : `Propojení se nepovedlo: ${e.message}`);
  // The window in Discord and the exchange of its answer for a login.
  async function consent(send, list) {
    const verifier = crypto.randomBytes(48).toString('base64url');
    const { code } = await send({
      client_id: saved.clientId, scopes: list, response_type: 'code',
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    });
    await token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: REDIRECT });
  }

  // Asks on a second connection. Discord signs a connection in only once, and dropping the first one
  // before the answer would give back a microphone muted from the panel.
  async function askAside(s, args) {
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('discord-timeout')), ASK_TIME);
        s.on('close', () => reject(new Error('Discord spojení ukončil.')));
        listen(s, () => !s.destroyed, (op, msg) => {
          if (sock === s) receive(op, msg);
          else if (op === OP.PING) write(OP.PONG, msg, s);
          else if (op === OP.CLOSE) reject(new Error(msg.message || 'Discord spojení ukončil.'));
          else if (msg.evt === 'READY') write(OP.FRAME, { cmd: 'AUTHORIZE', args, nonce: crypto.randomUUID() }, s);
          else if (msg.evt === 'ERROR') reject(new Error(msg.data?.message || 'Discord to odmítl.'));
          else if (msg.cmd === 'AUTHORIZE') resolve(msg.data);
        });
        write(OP.HANDSHAKE, { v: 1, client_id: saved.clientId }, s);
      });
    } finally { clearTimeout(timer); }
  }
  // Already linked and only asking for the camera and sharing: a refusal must not cost the link there is.
  async function askMore() {
    if (asking) return;
    asking = true;
    error = '';
    changed();
    const client = saved.clientId;
    let s = null;
    try {
      s = await openPipe();
      if (!s) throw new Error('discord-off');
      await consent((args) => askAside(s, args), [...SCOPES, ...CAMERA, ...SHARE]);
      asking = false;
      if (stopped || client !== saved.clientId) { s.destroy(); return; }
      // Goes on over the connection that got the answer; a new one could be kept waiting.
      const before = { mute, deaf };
      clearTimeout(retry);
      drop();
      keep = before;
      use(s);
      login();
    } catch (e) {
      s?.destroy();
      asking = false;
      error = unknownScope(e) ? 'Discord kameru a sdílení pro panel nepovolil.' : refusal(e);
      changed();
    }
  }

  // ---------- Voice ----------
  async function begin() {
    const mine = generation;
    wantAuth = false;
    try {
      for (const evt of ['VOICE_SETTINGS_UPDATE', 'VOICE_CHANNEL_SELECT']) await call('SUBSCRIBE', {}, { evt });
      settings(await call('GET_VOICE_SETTINGS'));
      if (keep && ((keep.mute && !mute) || (keep.deaf && !deaf))) settings(await call('SET_VOICE_SETTINGS', keep));
      keep = null;
      if (may(CAMERA)) await call('SUBSCRIBE', {}, { evt: 'VIDEO_STATE_UPDATE' }).catch(() => {});
      if (may(SHARE)) await call('SUBSCRIBE', {}, { evt: 'SCREENSHARE_STATE_UPDATE' }).catch(() => {});
      set('ready');
      await loadChannel();
    } catch (e) {
      if (mine !== generation) return;
      drop();
      set('connecting', e.message.startsWith('discord-') ? '' : e.message);
      again(10000);
    }
  }

  function settings(d) {
    if (typeof d.mute === 'boolean') mute = d.mute;
    if (typeof d.deaf === 'boolean') deaf = d.deaf;
    changed();
  }

  function member(d) {
    const v = d.voice_state || {};
    return {
      id: d.user.id, name: d.nick || d.user.global_name || d.user.username, avatar: d.user.avatar || null,
      muted: !!(v.self_mute || v.mute || v.suppress), deaf: !!(v.self_deaf || v.deaf),
      silenced: !!d.mute, volume: Math.round(d.volume ?? 100), speaking: channel?.members.get(d.user.id)?.speaking || false,
    };
  }

  // One read at a time; a change that arrives meanwhile triggers another round.
  let loading = null, stale = false, subscribed = null;
  function loadChannel() {
    stale = true;
    loading ??= (async () => {
      try { while (stale) { stale = false; await readChannel(); } } finally { loading = null; }
    })();
    return loading;
  }

  async function readChannel() {
    let c = await call('GET_SELECTED_VOICE_CHANNEL');
    if (subscribed && subscribed !== c?.id) {
      const old = subscribed;
      subscribed = null;
      for (const evt of CHANNEL_EVENTS) call('UNSUBSCRIBE', { channel_id: old }, { evt }).catch(() => {});
    }
    if (!c) { channel = null; camera = sharing = false; return changed(); }
    if (subscribed !== c.id) {
      channel = null;
      await Promise.all(CHANNEL_EVENTS.map((evt) => call('SUBSCRIBE', { channel_id: c.id }, { evt })));
      subscribed = c.id;
      // Read again: someone may have joined while the subscriptions were being set up.
      c = await call('GET_SELECTED_VOICE_CHANNEL');
      if (c?.id !== subscribed) { stale = true; return; }
    }
    const guild = c.guild_id ? (await call('GET_GUILD', { guild_id: c.guild_id }).catch(() => null))?.name || '' : '';
    const fresh = !channel;
    channel = { id: c.id, name: c.name || 'Soukromý hovor', guild, guildId: c.guild_id || '', members: new Map((c.voice_states || []).map((s) => [s.user.id, member(s)])) };
    if (fresh && c.guild_id) {
      saved.recent = [{ id: c.id, name: channel.name, guild }, ...(saved.recent || []).filter((r) => r.id !== c.id)].slice(0, 6);
      save();
    }
    changed();
  }

  function dispatch(evt, d) {
    if (evt === 'READY') { set('connecting'); login(); return; }
    if (evt === 'VOICE_SETTINGS_UPDATE') return settings(d);
    if (evt === 'VOICE_CHANNEL_SELECT') { loadChannel().catch(() => {}); return; }
    if (evt === 'VIDEO_STATE_UPDATE') { camera = !!d.active; return changed(); }
    if (evt === 'SCREENSHARE_STATE_UPDATE') { sharing = !!d.active; return changed(); }
    if (!channel) return;
    if (evt === 'VOICE_STATE_CREATE' || evt === 'VOICE_STATE_UPDATE') channel.members.set(d.user.id, member(d));
    else if (evt === 'VOICE_STATE_DELETE') channel.members.delete(d.user.id);
    else if (evt === 'SPEAKING_START' || evt === 'SPEAKING_STOP') {
      const m = channel.members.get(d.user_id);
      if (!m) return;
      m.speaking = evt === 'SPEAKING_START';
    } else return;
    changed();
  }

  const need = () => { if (status !== 'ready') throw new Error('discord-off'); };
  const inCall = (what) => { need(); if (!channel) throw new Error(`${what} v hovoru.`); };

  function allowed(rights) {
    inCall('Tohle jde jen');
    if (!may(rights)) throw new Error('Kameru a sdílení nejdřív povol na stránce Discord.');
  }
  // Discord may ask something on the PC, so only an early refusal is worth waiting for.
  async function toggle(cmd, rights) {
    allowed(rights);
    const done = call(cmd, {}, { timeout: ASK_TIME });
    done.catch(() => {});
    await Promise.race([done, new Promise((r) => setTimeout(r, 1500))]);
  }

  // ---------- People in other channels ----------
  const isVoice = (c) => c.type === 2;
  let voiceList = null;
  async function allVoice() {
    if (!voiceList || Date.now() - voiceList.at > 300000) {
      const { guilds } = await call('GET_GUILDS');
      const lists = await Promise.all(guilds.map((g) => call('GET_CHANNELS', { guild_id: g.id }).catch(() => ({ channels: [] }))));
      voiceList = { at: Date.now(), ids: lists.flatMap((l) => l.channels.filter(isVoice).map((c) => c.id)) };
    }
    return voiceList.ids;
  }
  // Pictures the panel may ask for: only of people it has really shown.
  const shown = new Map();
  function face(s) {
    const m = member(s);
    if (m.avatar) {
      shown.delete(m.id);
      shown.set(m.id, m.avatar);
      if (shown.size > 500) shown.delete(shown.keys().next().value);
    }
    return { id: m.id, name: m.name, avatar: m.avatar };
  }

  return {
    snapshot,
    start: connect,
    stop() { stopped = true; clearTimeout(retry); drop(); },
    setup(clientId) {
      if (!/^\d{17,20}$/.test(clientId)) throw new Error('Application ID je číslo se 17 až 20 číslicemi.');
      if (clientId !== saved.clientId) { saved = { clientId }; save(); }
      wantAuth = true;
      voiceList = null;
      set('connecting');
      connect();
    },
    authorize() { if (!sock) throw new Error('discord-off'); if (status === 'ready') askMore(); else authorize(); },
    async toggleMute() {
      need();
      // Unmuting while deafened has to undeafen too, the same as in Discord.
      settings(await call('SET_VOICE_SETTINGS', mute || deaf ? { mute: false, deaf: false } : { mute: true }));
    },
    async toggleDeaf() { need(); settings(await call('SET_VOICE_SETTINGS', { deaf: !deaf })); },
    async leave() { need(); await call('SELECT_VOICE_CHANNEL', { channel_id: null, timeout: 10 }); await loadChannel(); },
    async join(id) {
      need();
      if (channel?.id === id) return;
      // Pressing the channel is the user's own consent to being moved, so force is fine here.
      await call('SELECT_VOICE_CHANNEL', { channel_id: id, timeout: 10, force: true }, { timeout: 15000 });
      await loadChannel();
    },
    async guilds() { need(); return (await call('GET_GUILDS')).guilds.map((g) => ({ id: g.id, name: g.name })); },
    async channels(guildId) {
      need();
      const list = (await call('GET_CHANNELS', { guild_id: guildId })).channels;
      return list.filter(isVoice).map((c) => ({ id: c.id, name: c.name }));
    },
    // Occupied channels among those asked for, or among all of them.
    async people(ids) {
      need();
      const found = await Promise.all((ids || await allVoice()).map((id) => call('GET_CHANNEL', { channel_id: id }).catch(() => null)));
      return found.filter((c) => c?.voice_states?.length)
        .map((c) => ({ id: c.id, guild: c.guild_id || '', count: c.voice_states.length, people: c.voice_states.slice(0, 4).map(face) }));
    },
    async sounds() {
      need();
      const [list, { guilds }] = await Promise.all([call('GET_SOUNDBOARD_SOUNDS'), call('GET_GUILDS')]);
      const names = new Map(guilds.map((g) => [g.id, g.name]));
      return list.filter((s) => s.available !== false).map((s) => ({
        id: String(s.sound_id), from: names.has(s.guild_id) ? s.guild_id : '0', guild: names.get(s.guild_id) || 'Discord',
        name: s.name, emoji: (!s.emoji_id && s.emoji_name) || '', emojiId: s.emoji_id || '',
      }));
    },
    async play(from, id) {
      inCall('Zvuk jde pustit jen');
      try { await call('PLAY_SOUNDBOARD_SOUND', { guild_id: from, sound_id: id }); } catch (e) {
        if (e.message.startsWith('discord-')) throw e;
        throw new Error(from !== '0' && from !== channel?.guildId ? 'Discord zvuk nepustil. Zvuky z jiných serverů jdou jen s Nitrem.'
          : 'Discord zvuk nepustil. Zkontroluj, že nejsi ztlumený.');
      }
    },
    toggleCamera: () => toggle('TOGGLE_VIDEO', CAMERA),
    mayShare: () => allowed(SHARE),
    toggleShare: () => toggle('TOGGLE_SCREENSHARE', SHARE),
    async setUser(id, { volume, silenced }) {
      need();
      const m = channel?.members.get(id);
      if (!m || id === me) throw new Error('Tenhle člověk už v hovoru není.');
      const args = { user_id: id };
      if (volume !== undefined) args.volume = m.volume = Math.round(Math.max(0, Math.min(200, volume)));
      if (silenced !== undefined) args.mute = m.silenced = silenced;
      await call('SET_USER_VOICE_SETTINGS', args);
      changed();
    },
    hasAvatar: (id, hash) => channel?.members.get(id)?.avatar === hash || shown.get(id) === hash,
  };
}

module.exports = { createDiscord };
