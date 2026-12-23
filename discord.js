'use strict';
// Controls the Discord desktop app over its official local RPC pipe, using the user's own Discord application.
const net = require('node:net');
const fs = require('node:fs');
const crypto = require('node:crypto');

const SCOPES = ['identify', 'rpc', 'rpc.voice.read', 'rpc.voice.write'];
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
  let sock = null, retry = null, generation = 0, wantAuth = false, stopped = false;
  const pending = new Map();

  function save() {
    fs.writeFileSync(file + '.tmp', JSON.stringify(saved, null, 2));
    fs.renameSync(file + '.tmp', file);
  }

  // ---------- Publishing ----------
  let queued = null;
  function changed() {
    queued ??= setTimeout(() => { queued = null; onChange(snapshot()); }, 30);
  }
  function set(next, message = '') { status = next; error = message; changed(); }
  function snapshot() {
    return {
      status, error, clientId: saved.clientId || '', me, mute: mute || deaf, deaf, recent: saved.recent || [],
      channel: channel && { id: channel.id, name: channel.name, guild: channel.guild, members: [...channel.members.values()] },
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

  function write(op, body) {
    const data = Buffer.from(JSON.stringify(body));
    const head = Buffer.alloc(8);
    head.writeUInt32LE(op, 0);
    head.writeUInt32LE(data.length, 4);
    sock.write(Buffer.concat([head, data]));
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

    sock = s;
    let buf = Buffer.alloc(0);
    s.on('error', () => {});
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (sock === s && buf.length >= 8) {
        const op = buf.readUInt32LE(0), len = buf.readUInt32LE(4);
        if (len > 16 * 1024 * 1024) return s.destroy();
        if (buf.length < 8 + len) return;
        let msg = null;
        try { msg = JSON.parse(buf.toString('utf8', 8, 8 + len)); } catch { /* ignore a broken frame */ }
        buf = buf.subarray(8 + len);
        if (msg) receive(op, msg);
      }
    });
    s.on('close', () => {
      if (sock !== s) return;
      drop();
      set('offline');
      again(3000);
    });
    write(OP.HANDSHAKE, { v: 1, client_id: saved.clientId });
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
      const verifier = crypto.randomBytes(48).toString('base64url');
      const { code } = await call('AUTHORIZE', {
        client_id: saved.clientId, scopes: SCOPES, response_type: 'code',
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      }, { timeout: 300000 });
      await token({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: REDIRECT });
      await authenticate();
    } catch (e) {
      if (mine !== generation) return;
      return set('authorize', e.message === 'discord-timeout' ? 'Potvrzení v Discordu vypršelo.' : `Propojení se nepovedlo: ${e.message}`);
    }
    if (mine === generation) await begin();
  }

  // ---------- Voice ----------
  async function begin() {
    const mine = generation;
    wantAuth = false;
    try {
      for (const evt of ['VOICE_SETTINGS_UPDATE', 'VOICE_CHANNEL_SELECT']) await call('SUBSCRIBE', {}, { evt });
      settings(await call('GET_VOICE_SETTINGS'));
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
    if (!c) { channel = null; return changed(); }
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
    channel = { id: c.id, name: c.name || 'Soukromý hovor', guild, members: new Map((c.voice_states || []).map((s) => [s.user.id, member(s)])) };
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

  return {
    snapshot,
    start: connect,
    stop() { stopped = true; clearTimeout(retry); drop(); },
    setup(clientId) {
      if (!/^\d{17,20}$/.test(clientId)) throw new Error('Application ID je číslo se 17 až 20 číslicemi.');
      if (clientId !== saved.clientId) { saved = { clientId }; save(); }
      wantAuth = true;
      set('connecting');
      connect();
    },
    authorize() { if (!sock) throw new Error('discord-off'); authorize(); },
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
      return list.filter((c) => c.type === 2).map((c) => ({ id: c.id, name: c.name }));
    },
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
    hasAvatar: (id, hash) => channel?.members.get(id)?.avatar === hash,
  };
}

module.exports = { createDiscord };
