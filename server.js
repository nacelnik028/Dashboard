'use strict';
// Tablet deck: serves the touch panel and performs its button presses on this PC.
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const { createDiscord } = require('./discord.js');

const PORT = Number(process.env.DECK_PORT) || 8420;
const HOST = process.env.DECK_HOST || '0.0.0.0';
const DATA = process.env.DECK_DATA || path.join(__dirname, 'data');
const PUBLIC = path.join(__dirname, 'public');
const CONFIG_FILE = path.join(DATA, 'config.json');
const TOKENS_FILE = path.join(DATA, 'pairing.json');
const IMAGES = path.join(DATA, 'images');
fs.mkdirSync(IMAGES, { recursive: true });

// ---------- Windows helper ----------
// Two of them: one answers slow questions, the other only presses things, so touches never wait in line.
let nextId = 1;
function startHelper() {
  const pending = new Map();
  let proc = null;
  (function run() {
    proc = spawn('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'helper.ps1')],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    proc.stdin.on('error', () => {});
    proc.stderr.on('data', (d) => console.error('[helper]', String(d).trim()));
    readline.createInterface({ input: proc.stdout }).on('line', (line) => {
      let msg;
      try { msg = JSON.parse(line); } catch { return; }
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg.data); else p.reject(new Error(msg.error));
    });
    proc.on('error', (e) => console.error('[helper]', e.message));
    proc.on('close', () => {
      for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('helper-stopped')); }
      pending.clear();
      if (!closing) setTimeout(run, 1500);
    });
  })();
  return {
    kill: () => proc.kill(),
    ask: (cmd, args, timeout) => new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('helper-timeout')); }, timeout);
      pending.set(id, { resolve, reject, timer });
      proc.stdin.write(JSON.stringify({ id, cmd, ...args }) + '\n');
    }),
  };
}
let reader = null, presser = null;
const SLOW = new Set(['state', 'apps', 'icon', 'fileicon', 'top', 'drives', 'seek', 'sleep', 'power', 'screenoff', 'notices', 'steam', 'offer', 'offeropen', 'offermenu', 'offertab', 'offerpress', 'offerclose', 'screens', 'look']);
const ask = (cmd, args = {}, timeout = 15000) => (SLOW.has(cmd) ? reader : presser).ask(cmd, args, timeout);

// ---------- Installed apps and icons ----------
let apps = [];
async function loadApps() {
  const list = await ask('apps', {}, 40000);
  const seen = new Set();
  apps = list.filter((a) => a.id && !a.id.includes('"') && !seen.has(a.id) && seen.add(a.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'cs'));
}
const knownApp = (id) => apps.some((a) => a.id === id);

const icons = new Map();
function icon(appId, how = 'icon') {
  if (!icons.has(appId)) {
    const p = ask(how, how === 'icon' ? { appId } : { path: appId }).then((b64) => Buffer.from(b64, 'base64'));
    p.catch(() => icons.delete(appId));
    icons.set(appId, p);
  }
  return icons.get(appId);
}

// Steam keeps the covers of all games of the account on the disk.
let steamDir = null;
async function cover(appId) {
  const game = /^steam:\/\/rungameid\/(\d{1,10})$/.exec(appId)?.[1];
  if (!game) return null;
  steamDir ??= ask('steam').catch(() => { steamDir = null; return ''; });
  const dir = path.join(await steamDir, 'appcache', 'librarycache', game);
  const files = (await fs.promises.readdir(dir, { recursive: true }).catch(() => []))
    .filter((f) => /(^|[\\/])library_(600x900|capsule)\.jpg$/.test(f)).map((f) => path.join(dir, f));
  // An updated cover lands in a new folder beside the old one.
  const newest = files.map((f) => ({ f, at: fs.statSync(f).mtimeMs })).sort((a, b) => b.at - a.at)[0];
  return newest ? fs.promises.readFile(newest.f) : null;
}

// ---------- Own pictures on buttons ----------
const IMAGE_ID = /^[a-f0-9]{16}\.(png|jpg|webp)$/;
function saveImage(data) {
  const type = data[0] === 0x89 && data.toString('latin1', 1, 4) === 'PNG' ? 'png'
    : data[0] === 0xFF && data[1] === 0xD8 ? 'jpg' : data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
  if (!type) throw new Error('Tohle není obrázek PNG, JPEG ani WebP.');
  const id = `${hash(data).slice(0, 16)}.${type}`;
  fs.writeFileSync(path.join(IMAGES, id), data);
  return id;
}
// Unused pictures go away at the next start, not at once: the editor can still take a change back.
function dropImages() {
  const used = new Set(config.pages.flatMap((p) => p.buttons).map((b) => b.image));
  for (const f of fs.readdirSync(IMAGES)) if (IMAGE_ID.test(f) && !used.has(f)) fs.rmSync(path.join(IMAGES, f), { force: true });
}

// ---------- Discord ----------
const streams = new Set();
const sse = (d, event = 'discord') => `event: ${event}\ndata: ${JSON.stringify(d)}\n\n`;
const discord = createDiscord({
  file: path.join(DATA, 'discord.json'),
  onChange: (d) => { for (const s of streams) s.write(sse(d)); },
});
setInterval(() => { for (const s of streams) s.write(':\n\n'); }, 20000).unref();

// Faces and emojis are kept in memory, so Discord is asked for each only once.
const discordPics = new Map();
function discordPic(key) {
  if (!discordPics.has(key)) {
    if (discordPics.size >= 400) discordPics.delete(discordPics.keys().next().value);
    const p = fetch('https://cdn.discordapp.com/' + key, { signal: AbortSignal.timeout(10000) }).then(async (r) => {
      if (!r.ok) throw new Error('Bez obrázku.');
      return Buffer.from(await r.arrayBuffer());
    });
    p.catch(() => discordPics.delete(key));
    discordPics.set(key, p);
  }
  return discordPics.get(key);
}

// ---------- Buttons ----------
const VK = {
  ctrl: 0x11, shift: 0x10, alt: 0x12, win: 0x5B, enter: 0x0D, esc: 0x1B, tab: 0x09, space: 0x20,
  backspace: 0x08, delete: 0x2E, insert: 0x2D, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22,
  left: 0x25, up: 0x26, right: 0x27, down: 0x28, printscreen: 0x2C, pause: 0x13, apps: 0x5D,
  plus: 0xBB, minus: 0xBD, comma: 0xBC, period: 0xBE,
};
for (let i = 1; i <= 24; i++) VK['f' + i] = 0x6F + i;
for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') VK[c] = c.toUpperCase().charCodeAt(0);

function parseKeys(text) {
  const parts = String(text).toLowerCase().split('+').map((s) => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > 5) return null;
  const vks = parts.map((p) => VK[p]);
  return vks.every(Boolean) ? vks : null;
}

const ACTIONS = {
  playpause: () => ask('keys', { vks: [0xB3] }),
  next: () => ask('keys', { vks: [0xB0] }),
  prev: () => ask('keys', { vks: [0xB1] }),
  mute: () => ask('mute'),
  mic: () => ask('mic'),
  snip: () => ask('keys', { vks: [VK.win, VK.shift, VK.s] }),
  desktop: () => ask('keys', { vks: [VK.win, VK.d] }),
  taskmgr: () => ask('keys', { vks: [VK.ctrl, VK.shift, VK.esc] }),
  volup: () => ask('keys', { vks: [0xAF] }),
  voldown: () => ask('keys', { vks: [0xAE] }),
  screenshot: () => ask('keys', { vks: [VK.win, VK.printscreen] }),
  record: () => ask('keys', { vks: [VK.win, VK.alt, VK.r] }),
  taskview: () => ask('keys', { vks: [VK.win, VK.tab] }),
  lock: () => ask('lock'),
  screenoff: () => ask('screenoff'),
  // The PC falls asleep inside this call, so nobody waits for its answer.
  sleep: async () => { ask('sleep').catch(() => {}); },
  // Without a delay Windows does not force programs to close, so unsaved work can still stop it.
  restart: () => ask('power', { flags: '/r /t 0' }),
  shutdown: () => ask('power', { flags: '/s /t 0' }),
  discordMute: () => discord.toggleMute(),
  discordDeaf: () => discord.toggleDeaf(),
  discordLeave: () => discord.leave(),
  discordCamera: () => discord.toggleCamera(),
  // Only switches it off. Switched on this way, Discord would share a running game without asking.
  discordShare: () => {
    if (!discord.snapshot().sharing) throw new Error('Co sdílet, vybereš ťuknutím na Sdílet.');
    return discord.toggleShare();
  },
};

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function runSeries(steps) {
  for (const s of steps) {
    if (s.wait) { await wait(s.wait * 1000); continue; }
    const b = config.pages.flatMap((p) => p.buttons).find((x) => x.id === s.button);
    if (b && b.type !== 'series') { await press(b); await wait(250); }
  }
}

function press(b) {
  if (b.type === 'text') return ask('type', { text: b.text }, 30000);
  if (b.type === 'series') return runSeries(b.steps);
  if (b.type === 'action') return ACTIONS[b.action]();
  if (b.type === 'keys') return ask('keys', { vks: parseKeys(b.keys) });
  if (b.type === 'url') return ask('open', { target: b.url });
  if (b.type === 'voice') return discord.join(b.channel);
  if (b.type === 'sound') return discord.play(b.from, b.sound);
  if (!knownApp(b.appId)) throw new Error('app-missing');
  return b.appId.includes('://') ? ask('open', { target: b.appId }) : ask('app', { appId: b.appId });
}

const SNOWFLAKE = /^\d{17,20}$/;
// Sounds that come with Discord have short numbers and belong to server 0.
const SOUND = /^\d{1,20}$/;
const uid = () => crypto.randomBytes(5).toString('hex');

function cleanButton(b) {
  const out = { id: /^[\w-]{1,20}$/.test(b?.id) ? b.id : uid(), label: String(b?.label ?? '').trim().slice(0, 30), type: b?.type };
  if (!out.label) throw new Error('Tlačítko potřebuje název.');
  if (typeof b.emoji === 'string' && b.emoji.trim()) out.emoji = b.emoji.trim().slice(0, 12);
  if (/^#[0-9a-f]{6}$/i.test(b.color)) out.color = b.color.toLowerCase();
  if (IMAGE_ID.test(b.image)) out.image = b.image;
  if (b.look === 'icon') out.look = b.look;
  if (Number.isFinite(b.focus)) out.focus = Math.round(Math.max(0, Math.min(100, b.focus)));
  if (b.type === 'text') {
    const text = String(b.text ?? '').slice(0, 500);
    if (!text.trim()) throw new Error('Napiš text, který má tlačítko vložit.');
    return { ...out, text };
  }
  if (b.type === 'series') {
    const steps = (Array.isArray(b.steps) ? b.steps : []).slice(0, 12)
      .map((s) => (s?.wait ? { wait: Math.max(1, Math.min(10, Math.round(Number(s.wait)) || 1)) } : /^[\w-]{1,20}$/.test(s?.button) ? { button: s.button } : null)).filter(Boolean);
    if (!steps.some((s) => s.button)) throw new Error('Vyber aspoň jedno tlačítko, které má série zmáčknout.');
    return { ...out, steps };
  }
  if (b.type === 'action' && Object.hasOwn(ACTIONS, b.action)) return { ...out, action: b.action };
  if (b.type === 'keys') {
    if (!parseKeys(b.keys)) throw new Error('Tuhle zkratku neznám. Zkus třeba Ctrl+Shift+M.');
    return { ...out, keys: String(b.keys).trim() };
  }
  if (b.type === 'url') {
    let u;
    try { u = new URL(b.url); } catch { throw new Error('Adresa webu musí začínat https://'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Adresa webu musí začínat https://');
    return { ...out, url: u.href };
  }
  if (b.type === 'voice') {
    if (!SNOWFLAKE.test(b.channel) || !SNOWFLAKE.test(b.guild)) throw new Error('Vyber hlasový kanál.');
    return { ...out, channel: b.channel, guild: b.guild };
  }
  if (b.type === 'sound') {
    if (!SOUND.test(b.sound) || !SOUND.test(b.from)) throw new Error('Vyber zvuk ze seznamu.');
    return { ...out, sound: b.sound, from: b.from, ...(SNOWFLAKE.test(b.emojiId) ? { emojiId: b.emojiId } : {}) };
  }
  if (b.type === 'app' && typeof b.appId === 'string' && b.appId.length < 400) return { ...out, appId: b.appId };
  throw new Error('Vyber, co má tlačítko dělat.');
}

// What the home screen shows beside the buttons, and which pages are in the rail.
const WIDGETS = ['clock', 'voice', 'player', 'gauges', 'forecast', 'notices', 'note'];
const GAUGES = ['cpu', 'gpu', 'ram', 'vram'];
const RAIL = ['mixer', 'perf', 'discord', 'remote', 'timer'];
const pick = (list, known, usual) => (Array.isArray(list) ? [...new Set(list)].filter((x) => known.includes(x)) : usual.slice());
function cleanHome(h) {
  return {
    side: h?.side === 'right' ? 'right' : 'left',
    widgets: pick(h?.widgets, WIDGETS, WIDGETS.slice(0, 4)),
    gauges: pick(h?.gauges, GAUGES, GAUGES),
    rail: pick(h?.rail, RAIL, RAIL),
    note: String(h?.note ?? '').slice(0, 500),
  };
}

function cleanConfig(c) {
  if (!Array.isArray(c?.pages) || !c.pages.length || c.pages.length > 12) throw new Error('Neplatné rozložení.');
  return {
    home: cleanHome(c.home ?? config?.home),
    pages: c.pages.map((p) => {
      if (!Array.isArray(p?.buttons) || p.buttons.length > 60) throw new Error('Neplatné rozložení.');
      const cols = Number.isInteger(p.cols) && p.cols >= 2 && p.cols <= 8 ? { cols: p.cols } : {};
      return { name: String(p.name ?? '').trim().slice(0, 20) || 'Stránka', ...cols, buttons: p.buttons.map(cleanButton) };
    }),
  };
}

function defaultConfig() {
  const app = (label, ...names) => {
    for (const n of names) {
      const a = apps.find((x) => x.name === n);
      if (a) return { id: uid(), label, type: 'app', appId: a.id };
    }
    return null;
  };
  const act = (label, action) => ({ id: uid(), label, type: 'action', action });
  const url = (label, u) => ({ id: uid(), label, type: 'url', url: u });
  return {
    home: cleanHome(),
    pages: [
      { name: 'Hlavní', buttons: [
        app('Discord', 'Discord'), app('Spotify', 'Spotify'), app('Steam', 'Steam'), app('Chrome', 'Google Chrome'),
        app('Firefox', 'Firefox'), app('Soubory', 'Průzkumník souborů'), app('VS Code', 'Visual Studio Code'),
        app('OBS', 'OBS Studio'), url('YouTube', 'https://www.youtube.com/'),
        act('Výstřižek', 'snip'), act('Plocha', 'desktop'), act('Správce úloh', 'taskmgr'), act('Zamknout PC', 'lock'),
      ].filter(Boolean) },
      { name: 'Hry', buttons: [
        app('CS2', 'Counter-Strike 2'), app('VALORANT', 'VALORANT'), app('Minecraft', 'Minecraft Launcher'),
        app('Roblox', 'Roblox Player', 'Roblox'), app('Cyberpunk', 'Cyberpunk 2077'),
        app('Siege', "Tom Clancy's Rainbow Six Siege"), app('RimWorld', 'RimWorld'), app('Epic Games', 'Epic Games Launcher'),
      ].filter(Boolean) },
    ],
  };
}

function writeJson(file, value) {
  fs.writeFileSync(file + '.tmp', JSON.stringify(value, null, 2));
  fs.renameSync(file + '.tmp', file);
}

let config = null;
function loadConfig() {
  if (fs.existsSync(CONFIG_FILE)) {
    try { config = cleanConfig(JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'))); return; }
    catch (e) {
      const backup = CONFIG_FILE.replace('.json', `.vadny-${Date.now()}.json`);
      fs.copyFileSync(CONFIG_FILE, backup);
      console.error(`Rozložení tlačítek nešlo načíst (${e.message}). Záloha: ${backup}`);
    }
  }
  config = defaultConfig();
  writeJson(CONFIG_FILE, config);
}

// ---------- Settings ----------
const SETTINGS_FILE = path.join(DATA, 'settings.json');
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
let settings = cleanSettings({});
try { settings = cleanSettings(JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'))); } catch { /* defaults */ }

// ---------- Weather (Open-Meteo, only after a city is chosen) ----------
async function online(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error();
    return await r.json();
  } catch { throw new Error('Počasí se nepodařilo načíst.'); }
}
let weather = null;
async function getWeather() {
  const c = settings.city;
  if (!c) return null;
  const key = `${c.lat},${c.lon}`;
  if (weather?.key === key && Date.now() - weather.at < 15 * 60000) return weather.data;
  let d;
  try {
    d = await online(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&timezone=auto&forecast_days=6`
      + '&current=temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m'
      + '&hourly=temperature_2m,weather_code,precipitation_probability,is_day'
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset');
  } catch (e) {
    // An older forecast is better than none, for a while.
    if (weather?.key === key && Date.now() - weather.at < 3 * 3600000) return weather.data;
    throw e;
  }
  const from = Math.max(0, d.hourly.time.findLastIndex((t) => t <= d.current.time));
  const hours = d.hourly.time.slice(from, from + 24).map((t, i) => ({
    time: t.slice(11, 16), temp: Math.round(d.hourly.temperature_2m[from + i]), code: d.hourly.weather_code[from + i],
    rain: d.hourly.precipitation_probability[from + i] ?? 0, day: !!d.hourly.is_day[from + i],
  }));
  const days = d.daily.time.map((t, i) => ({
    date: t, code: d.daily.weather_code[i], max: Math.round(d.daily.temperature_2m_max[i]), min: Math.round(d.daily.temperature_2m_min[i]),
  }));
  const data = {
    city: c.name, temp: Math.round(d.current.temperature_2m), feels: Math.round(d.current.apparent_temperature),
    wind: Math.round(d.current.wind_speed_10m), code: d.current.weather_code, day: !!d.current.is_day,
    sunrise: d.daily.sunrise[0].slice(11, 16), sunset: d.daily.sunset[0].slice(11, 16), hours, days,
  };
  weather = { key, at: Date.now(), data };
  return data;
}
async function findCities(q) {
  const d = await online('https://geocoding-api.open-meteo.com/v1/search?count=6&language=cs&format=json&name=' + encodeURIComponent(q));
  return (d.results || []).map((r) => ({ name: r.name, area: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
}

// ---------- Tablet ----------
// The tablet reports its own battery: browsers refuse to read it over plain HTTP.
const tablets = new Map();
const plainAddress = (req) => (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
function noteTablet(ip, body) {
  const battery = Math.round(Number(body.battery));
  if (!(battery >= 0 && battery <= 100)) throw new Error('Neplatný stav baterie.');
  tablets.delete(ip);
  if (tablets.size >= 10) tablets.delete(tablets.keys().next().value);
  tablets.set(ip, { battery, charging: body.charging === true, version: /^[a-f0-9]{12}$/.test(body.version) ? body.version : '', at: Date.now() });
}
function tabletFor(ip) {
  const fresh = [...tablets].filter(([, t]) => Date.now() - t.at < 90000);
  const t = (fresh.find(([a]) => a === ip) || fresh.at(-1))?.[1];
  return t ? { battery: t.battery, charging: t.charging, current: t.version ? t.version === tabletVersion() : null } : null;
}

// Fingerprints of files on disk, reread at most every two seconds.
function fingerprint(read) {
  let at = 0, value = '';
  return () => {
    if (Date.now() - at > 2000) { at = Date.now(); try { value = read(); } catch { /* mid-copy: keep the last one */ } }
    return value;
  };
}
const tabletVersion = fingerprint(() => crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, 'dashboard-os', 'setup.sh'))).digest('hex').slice(0, 12));

// ---------- Mixer ----------
const programs = new Map([['system', 'system']]);
// Discord lets nobody choose from outside. So its own choice opens out of sight on the PC, the panel reads
// what it offers, shows that in its own way and then presses the same thing there.
let picking = null, offer = [];
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(ms, test) {
  for (const end = Date.now() + ms; ;) {
    const found = await test();
    if (found || Date.now() > end) return found;
    await nap(150);
  }
}
const readOffer = async () => JSON.parse((await ask('offer').catch(() => '')) || 'null');
async function closePicker() {
  if (!picking) return;
  clearTimeout(picking);
  picking = null;
  offer = [];
  if (await ask('offerclose').catch(() => false)) await nap(250);
  await ask('pickclose');
}
async function openPicker() {
  discord.mayShare();
  if (discord.snapshot().sharing) throw new Error('Už sdílíš. Nejdřív sdílení vypni.');
  await closePicker();
  const mine = picking = setTimeout(() => closePicker().catch(() => {}), 180000);
  try {
    // Discord goes aside before it opens the choice, or it would flash on the PC.
    await ask('pickopen');
    let pressed = false, since = 0;
    const got = await until(9000, async () => {
      if (discord.snapshot().sharing || picking !== mine) return { things: [] };
      const now = await readOffer();
      if (now) since ||= Date.now();
      else if (!pressed) pressed = await ask('offeropen');
      else await ask('offermenu');
      return now && (now.things.length || Date.now() - since > 1500) ? now : null;
    });
    if (picking !== mine) { await ask('offerclose').catch(() => {}); return { closed: true }; }
    if (discord.snapshot().sharing) { await closePicker(); return { closed: true }; }
    if (!got) throw new Error('Discord nabídku neukázal. Zkus to ještě jednou.');
    const screens = await ask('screens'), seen = new Map();
    offer = Array.from({ length: screens }, (_, i) => ({ screen: i, name: screens > 1 ? `Obrazovka ${i + 1}` : 'Celá obrazovka' }));
    for (const { name, window } of got.things) {
      const nth = seen.get(name) ?? 0;
      seen.set(name, nth + 1);
      offer.push({ name, nth, window });
    }
    return { offer: offer.map((o, id) => ({ id, name: o.name, screen: o.screen !== undefined })) };
  } catch (e) {
    await closePicker().catch(() => {});
    throw e;
  }
}
function offered(id) {
  if (!picking) throw new Error('Výběr už skončil. Ťukni znovu na Sdílet.');
  const o = offer[id];
  if (!o) throw new Error('Tohle už v nabídce není.');
  return o;
}
async function share(o) {
  const windows = offer.filter((x) => x.screen === undefined).map((x) => x.name), screens = offer.length - windows.length;
  const on = () => discord.snapshot().sharing;
  const wantTab = o.screen === undefined ? 0 : 1;
  let before = '', target = null;
  try {
    // Nothing is pressed until the right tab is open and its list stands still, or something else could get shared.
    await until(6000, async () => {
      const now = await readOffer();
      if (!now) return false;
      if (now.tab !== wantTab) { before = ''; await ask('offertab', { n: wantTab }); await nap(250); return false; }
      const names = now.things.map((t) => t.name), key = JSON.stringify(names), still = key === before;
      before = key;
      if (!still || !names.length) return false;
      if (wantTab === 0) target = names.filter((n) => n === o.name).length > o.nth ? { name: o.name, nth: o.nth } : null;
      else if (names.length === screens && !names.some((n) => windows.includes(n))) {
        const name = names[o.screen];
        target = { name, nth: names.slice(0, o.screen).filter((n) => n === name).length };
      }
      return true;
    });
    if (!target || !await ask('offerpress', target)) throw new Error('Tohle už Discord nenabízí. Otevři výběr znovu.');
    if (!await until(8000, on)) throw new Error('Discord sdílení nespustil. Zkus to ještě jednou.');
    // The choice closes by itself now; a click beside it could land on something else.
    await until(1500, async () => !await readOffer());
  } finally {
    await closePicker().catch(() => {});
  }
}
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
  if (!file) throw new Error('Tahle aplikace už nehraje.');
  return file;
}

// ---------- Live state ----------
const state = { cpu: 0, cores: [], ram: null, gpu: null, net: null, volume: null, muted: false, mic: null, media: null };
const past = { cpu: [], gpu: [], down: [], up: [] };
function remember() {
  for (const [k, v] of Object.entries({ cpu: state.cpu, gpu: state.gpu?.percent ?? null, down: state.net?.down ?? 0, up: state.net?.up ?? 0 })) {
    past[k].push(v);
    if (past[k].length > 120) past[k].shift();
  }
}
let art = null;

let lastCpu = null;
function sampleCpu() {
  const cores = os.cpus().map((c) => ({ idle: c.times.idle, total: Object.values(c.times).reduce((a, b) => a + b, 0) }));
  const load = (now, old) => (now.total > old.total ? Math.round(100 * (1 - (now.idle - old.idle) / (now.total - old.total))) : 0);
  const sum = cores.reduce((a, c) => ({ idle: a.idle + c.idle, total: a.total + c.total }), { idle: 0, total: 0 });
  if (lastCpu && sum.total > lastCpu.all.total) {
    state.cpu = load(sum, lastCpu.all);
    state.cores = cores.map((c, i) => load(c, lastCpu.cores[i] || c));
  }
  lastCpu = { all: sum, cores };
  const all = os.totalmem(), used = all - os.freemem();
  state.ram = { percent: Math.round(100 * used / all), used: used / 2 ** 30, total: all / 2 ** 30 };
}

let gpuProc = null;
function watchGpu() {
  gpuProc = spawn('nvidia-smi', ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw,fan.speed,name',
    '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  gpuProc.on('error', () => { state.gpu = null; });
  readline.createInterface({ input: gpuProc.stdout }).on('line', (line) => {
    const parts = line.split(','), [load, temp, used, total, power, fan] = parts.map(Number);
    if (!Number.isFinite(load)) return;
    state.gpu = { percent: load, temp: Math.round(temp), used: used / 1024, total: total / 1024,
      power: Number.isFinite(power) ? Math.round(power) : null, fan: Number.isFinite(fan) ? fan : null,
      name: parts.slice(6).join(',').trim().replace(/^NVIDIA (GeForce )?/, '') };
  });
  gpuProc.on('close', (code) => { state.gpu = null; if (!closing && code !== null) setTimeout(watchGpu, 10000); });
}

function imageType(d) {
  if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
  if (d.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (d.toString('latin1', 0, 2) === 'BM') return 'image/bmp';
  return 'image/jpeg';
}

let stateBusy = null, lastNet = null;
function sampleNet(raw) {
  const [rx, tx] = JSON.parse(raw), at = Date.now();
  // Counters start again when an adapter changes; skip that one sample.
  if (lastNet && at - lastNet.at > 200) {
    const s = (at - lastNet.at) / 1000;
    state.net = { down: Math.max(0, rx - lastNet.rx) / s, up: Math.max(0, tx - lastNet.tx) / s };
    if (rx < lastNet.rx || tx < lastNet.tx) state.net = { down: 0, up: 0 };
  } else if (lastNet) return;
  lastNet = { rx, tx, at };
}
function refreshState() {
  stateBusy ??= ask('state').then((s) => {
    state.volume = s.volume < 0 ? null : s.volume;
    state.muted = s.muted === 1;
    state.mic = s.mic < 0 ? null : s.mic === 1 ? 'muted' : 'live';
    sampleNet(s.net);
    if (s.media) {
      const { art: b64, ...m } = s.media;
      if (b64) { const data = Buffer.from(b64, 'base64'); art = { key: m.key, type: imageType(data), data }; }
      m.art = art?.key === m.key ? crypto.createHash('sha1').update(art.data).digest('hex').slice(0, 12) : null;
      delete m.key;
      state.media = m;
    } else state.media = null;
  }).catch(() => {}).finally(() => { stateBusy = null; });
  return stateBusy;
}

// ---------- Notifications ----------
// Kept only in memory. The tablet gets what the settings allow and nothing more.
let notices = null, noticeAccess = true, noticeBusy = false, noticesSent = '';
function noticeView() {
  if (settings.notify === 'off' || !notices) return { access: noticeAccess, list: [] };
  const muted = new Set(settings.muted.map((a) => a.id));
  return { access: noticeAccess, list: [...notices.values()].filter((n) => !muted.has(n.app)).sort((a, b) => b.at - a.at).slice(0, 40)
    .map((n) => (settings.notify === 'name' ? { ...n, title: '', text: '' } : n)) };
}
function sendNotices(fresh = []) {
  const view = noticeView(), key = JSON.stringify(view);
  if (key === noticesSent) return;
  noticesSent = key;
  for (const s of streams) s.write(sse({ ...view, fresh: view.list.map((n) => n.id).filter((id) => fresh.includes(id)) }, 'notices'));
}
async function watchNotices() {
  if (noticeBusy || settings.notify === 'off') return;
  noticeBusy = true;
  try {
    const r = await ask('notices', { all: !notices });
    const first = !notices, here = new Set(r.ids);
    noticeAccess = r.access;
    notices ??= new Map();
    const fresh = r.fresh.filter((n) => !notices.has(n.id));
    for (const n of fresh) {
      const [title = '', ...rest] = n.texts;
      notices.set(n.id, { id: n.id, app: n.app, name: n.name || 'Windows', title: title.slice(0, 200), text: rest.join('\n').slice(0, 600), at: n.at });
    }
    for (const id of notices.keys()) if (!here.has(id)) notices.delete(id);
    // What was waiting on the PC before the start is not news.
    sendNotices(first ? [] : fresh.map((n) => n.id));
  } catch { /* the helper restarts by itself; try again in a second */ } finally { noticeBusy = false; }
}
function noticeApps() {
  const all = new Map(settings.muted.map((a) => [a.id, a.name]));
  for (const n of notices?.values() ?? []) if (n.app) all.set(n.app, n.name);
  return [...all].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
}

// ---------- Pairing ----------
const pin = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
let tokens = [];
try { tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8')); } catch { /* nothing paired yet */ }
let wrong = 0, lockedUntil = 0;

function paired(req) {
  const m = /(?:^|;\s*)deck=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  return !!m && tokens.includes(hash(m[1]));
}

function isLocalNetwork(addr) {
  const a = (addr || '').replace(/^::ffff:/, '');
  return a === '::1' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a) || /^(fe80|f[cd])/i.test(a);
}

// ---------- HTTP ----------
const TYPES = { '.sh': 'text/plain; charset=utf-8', '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
const FILES = { '/': 'index.html', '/editor': 'editor.html', '/setup.sh': '../dashboard-os/setup.sh', '/check.sh': '../dashboard-os/check.sh' };
for (const f of ['style.css', 'editor.css', 'core.js', 'forms.js', 'notices.js', 'editor.js', 'app.js', 'pages.js', 'discord.js', 'keyboard.js', 'icon.svg', 'fonts/Geist.ttf']) FILES['/' + f] = f;
// Forms that the panel and the editor share are put into both pages here.
const PARTS = ['keyform.html', 'setform.html'];
function readPage(f) {
  const data = fs.readFileSync(path.join(PUBLIC, f));
  return f.endsWith('.html') ? Buffer.from(data.toString('utf8').replace(/<!-- ([a-z]+\.html) -->/g, (all, p) => (PARTS.includes(p) ? fs.readFileSync(path.join(PUBLIC, p), 'utf8') : all))) : data;
}

// Read once at the start, so new files on the disk never meet a server that does not know them yet.
const pages = new Map([...new Set(Object.values(FILES))].filter((f) => !f.startsWith('..')).map((f) => [f, readPage(f)]));
const build = hash([...pages].map(([f, data]) => `${f}:${hash(data)}`).join('|')).slice(0, 12);
const pageFile = (f) => pages.get(f) ?? readPage(f);

function send(res, code, body, headers = {}) {
  const raw = Buffer.isBuffer(body);
  res.writeHead(code, { 'Content-Type': raw ? 'application/octet-stream' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(raw ? body : JSON.stringify(body));
}

function readRaw(req, limit) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('too-large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
}
async function readBody(req) {
  const raw = await readRaw(req, 200000);
  try { return JSON.parse(raw.toString('utf8') || '{}'); } catch { throw new Error('Neplatný požadavek.'); }
}
// Screens other than this PC that have the panel open right now.
const screens = () => new Set([...streams].map((s) => s.from).filter((a) => a !== '::1' && !a.startsWith('127.') && !addresses().includes(a))).size;

async function handle(req, res) {
  if (!isLocalNetwork(req.socket.remoteAddress)) return send(res, 403, { error: 'Jen z domácí sítě.' });
  const url = new URL(req.url, 'http://deck');
  const route = `${req.method} ${url.pathname}`;

  if (req.method === 'GET' && Object.hasOwn(FILES, url.pathname)) {
    const f = FILES[url.pathname];
    return send(res, 200, pageFile(f), { 'Content-Type': TYPES[path.extname(f)],
      ...(f.endsWith('.ttf') ? { 'Cache-Control': 'max-age=604800' } : {}),
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; frame-ancestors 'self'" });
  }
  // A custom header cannot be sent by another website without our consent, so it blocks cross-site presses.
  if (req.method !== 'GET' && req.headers['x-deck'] !== '1') return send(res, 403, { error: 'Neplatný požadavek.' });

  if (route === 'POST /api/pair') {
    if (Date.now() < lockedUntil) return send(res, 429, { error: 'Moc pokusů. Zkus to za minutu.' });
    const body = await readBody(req);
    if (String(body.pin ?? '') !== pin) {
      if (++wrong >= 5) { wrong = 0; lockedUntil = Date.now() + 60000; }
      return send(res, 401, { error: 'PIN nesedí. Najdeš ho v okně aplikace na PC.' });
    }
    wrong = 0;
    const token = crypto.randomBytes(32).toString('hex');
    tokens = [...tokens, hash(token)].slice(-10);
    writeJson(TOKENS_FILE, tokens);
    return send(res, 200, { ok: true }, { 'Set-Cookie': `deck=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000` });
  }
  // Open to the home network without a PIN: the reporting script has no cookie, and all it can change is this number.
  if (route === 'POST /api/tablet') { noteTablet(plainAddress(req), await readBody(req)); return send(res, 200, { ok: true }); }
  if (!paired(req)) return send(res, 401, { error: 'pair' });

  switch (route) {
    case 'GET /api/state': return send(res, 200, { ...state, tablet: tabletFor(plainAddress(req)), screens: screens(), build,
      rev: hash(JSON.stringify(config)).slice(0, 12), srev: hash(JSON.stringify(settings)).slice(0, 12) });
    case 'GET /api/history': return send(res, 200, past);
    case 'GET /api/top': return send(res, 200, JSON.parse(await ask('top')));
    case 'GET /api/drives': return send(res, 200, JSON.parse(await ask('drives')));
    case 'GET /api/settings': return send(res, 200, settings);
    case 'PUT /api/settings': {
      const next = cleanSettings(await readBody(req));
      writeJson(SETTINGS_FILE, next);
      settings = next;
      if (settings.notify === 'off') notices = null; else await watchNotices();
      sendNotices();
      return send(res, 200, settings);
    }
    case 'GET /api/weather': return send(res, 200, await getWeather());
    case 'GET /api/cities': {
      const q = (url.searchParams.get('q') || '').trim().slice(0, 60);
      return send(res, 200, q.length < 2 ? [] : await findCities(q));
    }
    case 'GET /api/mixer': return send(res, 200, await mixer());
    case 'POST /api/mixer': {
      const { id, volume, muted } = await readBody(req);
      if (volume !== undefined && !Number.isFinite(volume)) return send(res, 400, { error: 'Neplatná hlasitost.' });
      await ask('appvol', { path: program(id), volume: volume === undefined ? -1 : Math.round(Math.max(0, Math.min(100, volume))), mute: muted === undefined ? -1 : muted ? 1 : 0 });
      return send(res, 200, { ok: true });
    }
    case 'GET /api/mixer/icon': {
      const file = program(url.searchParams.get('id') || '');
      if (file === 'system') return send(res, 404, { error: 'Bez ikony.' });
      return send(res, 200, await icon(file, 'fileicon'), { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' });
    }
    case 'POST /api/output': {
      const { device } = await readBody(req);
      if (!JSON.parse(await ask('mixer')).outputs.some((o) => o.id === device)) return send(res, 400, { error: 'Tenhle výstup už není připojený.' });
      await ask('output', { device });
      await refreshState();
      return send(res, 200, { ok: true });
    }
    case 'POST /api/seek': {
      const position = Number((await readBody(req)).position);
      if (!(position >= 0 && position < 86400)) return send(res, 400, { error: 'Neplatná pozice.' });
      await ask('seek', { position });
      await refreshState();
      return send(res, 200, { ok: true });
    }
    case 'POST /api/mouse': {
      const b = await readBody(req);
      const int = (v, max) => Math.max(-max, Math.min(max, Math.round(Number(v) || 0)));
      await ask('mouse', { dx: int(b.dx, 4000), dy: int(b.dy, 4000), wheel: int(b.wheel, 6000), hwheel: int(b.hwheel, 6000),
        button: [0, 1, 2].includes(b.button) ? b.button : 0, what: [1, 2, 3].includes(b.what) ? b.what : 0 });
      return send(res, 200, { ok: true });
    }
    case 'POST /api/type': {
      const text = String((await readBody(req)).text ?? '').slice(0, 1000);
      if (text) await ask('type', { text }, 30000);
      return send(res, 200, { ok: true });
    }
    case 'POST /api/keys': {
      const vks = parseKeys((await readBody(req)).keys);
      if (!vks) return send(res, 400, { error: 'Tuhle klávesu neznám.' });
      await ask('keys', { vks });
      return send(res, 200, { ok: true });
    }
    case 'GET /api/config': return send(res, 200, config);
    case 'PUT /api/config': {
      const next = cleanConfig(await readBody(req));
      writeJson(CONFIG_FILE, next);
      config = next;
      return send(res, 200, config);
    }
    case 'GET /api/apps': await loadApps(); return send(res, 200, apps);
    case 'GET /api/icon': {
      const id = url.searchParams.get('app') || '';
      if (!knownApp(id)) return send(res, 404, { error: 'Neznámá aplikace.' });
      return send(res, 200, await icon(id), { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' });
    }
    case 'GET /api/cover': {
      const data = await cover(url.searchParams.get('app') || '');
      return data ? send(res, 200, data, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' }) : send(res, 404, { error: 'Bez obalu.' });
    }
    case 'GET /api/image': {
      const id = url.searchParams.get('id') || '', file = path.join(IMAGES, id);
      if (!IMAGE_ID.test(id) || !fs.existsSync(file)) return send(res, 404, { error: 'Bez obrázku.' });
      const data = fs.readFileSync(file);
      return send(res, 200, data, { 'Content-Type': imageType(data), 'Cache-Control': 'private, max-age=31536000' });
    }
    case 'POST /api/image': return send(res, 200, { id: saveImage(await readRaw(req, 3000000)) });
    case 'GET /api/notices/apps': return send(res, 200, { access: noticeAccess, apps: noticeApps() });
    case 'GET /api/notices/icon': {
      const id = url.searchParams.get('app') || '';
      if (!noticeApps().some((a) => a.id === id)) return send(res, 404, { error: 'Neznámá aplikace.' });
      return send(res, 200, await icon(id), { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' });
    }
    case 'GET /api/art':
      return art ? send(res, 200, art.data, { 'Content-Type': art.type }) : send(res, 404, { error: 'Bez obalu.' });
    case 'GET /api/events':
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.from = plainAddress(req);
      res.write(sse(discord.snapshot()));
      res.write(sse({ ...noticeView(), fresh: [] }, 'notices'));
      streams.add(res);
      res.on('close', () => streams.delete(res));
      return;
    case 'GET /api/avatar': {
      const user = url.searchParams.get('user') || '', hash = url.searchParams.get('hash') || '';
      if (!SNOWFLAKE.test(user) || !/^(a_)?[a-f0-9]{32}$/.test(hash) || !discord.hasAvatar(user, hash)) return send(res, 404, { error: 'Bez obrázku.' });
      return send(res, 200, await discordPic(`avatars/${user}/${hash}.png?size=128`), { 'Content-Type': 'image/png', 'Cache-Control': 'private, max-age=86400' });
    }
    case 'GET /api/emoji': {
      const id = url.searchParams.get('id') || '';
      if (!SNOWFLAKE.test(id)) return send(res, 404, { error: 'Bez obrázku.' });
      return send(res, 200, await discordPic(`emojis/${id}.webp?size=128`), { 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=604800' });
    }
    case 'GET /api/discord/guilds': return send(res, 200, await discord.guilds());
    case 'GET /api/discord/channels': {
      const guild = url.searchParams.get('guild') || '';
      if (!SNOWFLAKE.test(guild)) return send(res, 400, { error: 'Neznámý server.' });
      return send(res, 200, await discord.channels(guild));
    }
    case 'GET /api/discord/people': {
      const ids = url.searchParams.get('ids');
      const list = ids === null ? null : ids.split(',').filter((x) => SNOWFLAKE.test(x)).slice(0, 100);
      return send(res, 200, await discord.people(list));
    }
    case 'GET /api/discord/sounds': return send(res, 200, await discord.sounds());
    case 'POST /api/discord/sound': {
      const { from, sound } = await readBody(req);
      if (!SOUND.test(from) || !SOUND.test(sound)) return send(res, 400, { error: 'Neznámý zvuk.' });
      await discord.play(from, sound);
      return send(res, 200, { ok: true });
    }
    case 'POST /api/discord/pick': return send(res, 200, await openPicker());
    case 'GET /api/discord/pick/look': {
      const { screen = -1, window = 0 } = offered(Number(url.searchParams.get('id')));
      return send(res, 200, Buffer.from(await ask('look', { window, screen }), 'base64'), { 'Content-Type': 'image/jpeg' });
    }
    case 'POST /api/discord/pick/choose': {
      await share(offered((await readBody(req)).id));
      return send(res, 200, { ok: true });
    }
    case 'POST /api/discord/pick/close': {
      await closePicker();
      return send(res, 200, { ok: true });
    }
    case 'POST /api/discord/setup': discord.setup(String((await readBody(req)).clientId ?? '')); return send(res, 200, { ok: true });
    case 'POST /api/discord/authorize': discord.authorize(); return send(res, 200, { ok: true });
    case 'POST /api/discord/join': {
      const { channel } = await readBody(req);
      if (!SNOWFLAKE.test(channel)) return send(res, 400, { error: 'Neznámý kanál.' });
      await discord.join(channel);
      return send(res, 200, { ok: true });
    }
    case 'POST /api/discord/user': {
      const { user, volume, silenced } = await readBody(req);
      if (volume !== undefined && !Number.isFinite(volume)) return send(res, 400, { error: 'Neplatná hlasitost.' });
      await discord.setUser(String(user), { volume, silenced: silenced === undefined ? undefined : !!silenced });
      return send(res, 200, { ok: true });
    }
    case 'POST /api/press': {
      const { id } = await readBody(req);
      const b = config.pages.flatMap((p) => p.buttons).find((x) => x.id === id);
      if (!b) return send(res, 404, { error: 'Tohle tlačítko už neexistuje.' });
      await press(b);
      await refreshState();
      return send(res, 200, { ok: true });
    }
    case 'POST /api/action': {
      const { action } = await readBody(req);
      if (!Object.hasOwn(ACTIONS, action)) return send(res, 400, { error: 'Neznámá akce.' });
      await ACTIONS[action]();
      await refreshState();
      return send(res, 200, { ok: true });
    }
    case 'POST /api/volume': {
      const v = Number((await readBody(req)).value);
      if (!Number.isFinite(v)) return send(res, 400, { error: 'Neplatná hlasitost.' });
      await ask('volume', { value: Math.round(Math.max(0, Math.min(100, v))) });
      return send(res, 200, { ok: true });
    }
    default: return send(res, 404, { error: 'Nenalezeno.' });
  }
}

const FRIENDLY = {
  'no-mic': 'PC nemá žádný mikrofon.', 'no-speaker': 'PC nemá žádný zvukový výstup.',
  'share-button': 'Tlačítko sdílení jsem v Discordu nenašel. Otevři na PC hlavní okno Discordu a zkus to znovu.',
  'discord-hidden': 'Okno Discordu na PC je zavřené nebo schované. Otevři ho a zkus to znovu.',
  'discord-off': 'Discord na PC neběží nebo ještě není propojený.', 'discord-timeout': 'Discord neodpověděl včas.',
  'app-missing': 'Tahle aplikace už na PC není.', 'helper-timeout': 'PC neodpovědělo včas.', 'helper-stopped': 'Zkus to za chvilku znovu.',
  'no-media': 'Teď nic nehraje.', 'no-seek': 'Tenhle přehrávač přetáčení neumí.', 'output-failed': 'Výstup se nepodařilo přepnout.',
  'too-large': 'Tenhle soubor je moc velký.',
  'type-blocked': 'Windows psaní do tohohle okna nepovolily.',
};
const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (res.headersSent) return res.end();
    send(res, 400, { error: FRIENDLY[e.message] || e.message || 'Nepovedlo se.' });
  });
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} už používá jiný program. Neběží panel už v jiném okně?` : e.message);
  shutdown(1);
});

// ---------- Start ----------
let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  // Discord must not stay outside the screen.
  if (picking) await Promise.race([closePicker().catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  discord.stop();
  reader?.kill();
  presser?.kill();
  gpuProc?.kill();
  process.exit(code);
}
process.on('SIGINT', () => shutdown());
process.on('SIGTERM', () => shutdown());
process.on('SIGHUP', () => shutdown());

function addresses() {
  return Object.entries(os.networkInterfaces())
    .filter(([name]) => !/vethernet|virtualbox|vmware|loopback|wsl/i.test(name))
    .flatMap(([, list]) => list).filter((i) => i.family === 'IPv4' && !i.internal && isLocalNetwork(i.address) && !i.address.startsWith('169.254.'))
    .map((i) => i.address);
}

(async () => {
  console.log('Spouštím panel...');
  reader = startHelper();
  presser = startHelper();
  ask('pickclose').catch(() => {});
  await loadApps();
  loadConfig();
  dropImages();
  sampleCpu();
  setInterval(sampleCpu, 1000);
  watchGpu();
  discord.start();
  await refreshState();
  setInterval(refreshState, 1000);
  setInterval(remember, 1000);
  setInterval(watchNotices, 1000);
  server.listen(PORT, HOST, () => {
    const list = HOST === '0.0.0.0' ? addresses() : [HOST];
    console.log('\n  Na tabletu otevři v prohlížeči:\n');
    for (const a of list) console.log(`     http://${a}:${PORT}`);
    console.log(`\n  PIN pro první připojení:  ${pin}\n`);
    console.log(`  Úpravy panelu na tomhle PC:  http://localhost:${PORT}/editor\n`);
    console.log('  Tohle okno nech otevřené, dokud panel používáš.\n');
  });
})().catch((e) => { console.error('Panel se nepodařilo spustit:', e.message); shutdown(1); });
