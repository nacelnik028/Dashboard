'use strict';
// The buttons and the home screen: what is allowed in them and where they are stored.
const fs = require('node:fs');
const { hash, uid, clamp, problem } = require('./util.js');
const { writeJson, setAside, asideOf } = require('./store.js');

// ---------- Key shortcuts ----------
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
  const vks = parts.map((p) => (Object.hasOwn(VK, p) ? VK[p] : 0));
  return vks.every(Boolean) ? vks : null;
}

// ---------- What a button can be ----------
const ACTION_IDS = ['playpause', 'next', 'prev', 'mute', 'mic', 'snip', 'desktop', 'taskmgr', 'volup', 'voldown', 'screenshot', 'record', 'taskview',
  'lock', 'screenoff', 'sleep', 'restart', 'shutdown', 'discordMute', 'discordDeaf', 'discordLeave', 'discordCamera', 'discordShare'];
const IMAGE_ID = /^[a-f0-9]{16}\.(png|jpg|webp)$/;
const SNOWFLAKE = /^\d{17,20}$/;
// Sounds that come with Discord have short numbers and belong to server 0.
const SOUND = /^\d{1,20}$/;
// Without the check of its type, a missing id would pass as the word "undefined".
const isId = (x) => typeof x === 'string' && /^[\w-]{1,20}$/.test(x);

function cleanButton(b) {
  const out = { id: isId(b?.id) ? b.id : uid(), label: String(b?.label ?? '').trim().slice(0, 30), type: b?.type };
  if (!out.label) throw new Error('Tlačítko potřebuje název.');
  if (typeof b.emoji === 'string' && b.emoji.trim()) out.emoji = b.emoji.trim().slice(0, 12);
  if (/^#[0-9a-f]{6}$/i.test(b.color)) out.color = b.color.toLowerCase();
  if (IMAGE_ID.test(b.image)) out.image = b.image;
  if (b.look === 'icon') out.look = b.look;
  if (Number.isFinite(b.focus)) out.focus = Math.round(clamp(b.focus, 0, 100));
  const does = CLEAN[Object.hasOwn(CLEAN, b.type) ? b.type : 'none'](b);
  return { ...out, ...does };
}
const CLEAN = {
  none() { throw new Error('Vyber, co má tlačítko dělat.'); },
  text(b) {
    const text = String(b.text ?? '').slice(0, 500);
    if (!text.trim()) throw new Error('Napiš text, který má tlačítko vložit.');
    return { text };
  },
  series(b) {
    const steps = (Array.isArray(b.steps) ? b.steps : []).slice(0, 12)
      .map((s) => (s?.wait ? { wait: clamp(Math.round(Number(s.wait)) || 1, 1, 10) } : isId(s?.button) ? { button: s.button } : null)).filter(Boolean);
    if (!steps.some((s) => s.button)) throw new Error('Vyber aspoň jedno tlačítko, které má série zmáčknout.');
    return { steps };
  },
  action(b) { return ACTION_IDS.includes(b.action) ? { action: b.action } : CLEAN.none(); },
  keys(b) {
    if (!parseKeys(b.keys)) throw new Error('Tuhle zkratku neznám. Zkus třeba Ctrl+Shift+M.');
    return { keys: String(b.keys).trim() };
  },
  url(b) {
    let u;
    try { u = new URL(b.url); } catch { throw new Error('Adresa webu musí začínat https://'); }
    if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Adresa webu musí začínat https://');
    return { url: u.href };
  },
  voice(b) {
    if (!SNOWFLAKE.test(b.channel) || !SNOWFLAKE.test(b.guild)) throw new Error('Vyber hlasový kanál.');
    return { channel: b.channel, guild: b.guild };
  },
  sound(b) {
    if (!SOUND.test(b.sound) || !SOUND.test(b.from)) throw new Error('Vyber zvuk ze seznamu.');
    return { sound: b.sound, from: b.from, ...(SNOWFLAKE.test(b.emojiId) ? { emojiId: b.emojiId } : {}) };
  },
  app(b) { return typeof b.appId === 'string' && b.appId.length < 400 ? { appId: b.appId } : CLEAN.none(); },
};

// ---------- Home screen ----------
// What it shows beside the buttons, and which pages are in the rail.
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

// Programs that bring their page to the front of the panel, and whether it shows git. What a page does not have, it says nothing about.
function cleanApps(p) {
  const seen = new Set();
  const apps = (Array.isArray(p.apps) ? p.apps : []).filter((a) => typeof a?.id === 'string' && a.id && a.id.length < 400 && !seen.has(a.id) && seen.add(a.id)).slice(0, 20)
    .map((a) => ({ id: a.id, name: String(a.name ?? '').trim().slice(0, 60) || a.id.slice(0, 60) }));
  return { ...(apps.length ? { apps } : {}), ...(p.games === true ? { games: true } : {}), ...(p.git === true ? { git: true } : {}) };
}

// Pages and buttons are found by their id when two devices change them at once, so no id may repeat.
function cleanConfig(c, usualHome) {
  if (!Array.isArray(c?.pages) || !c.pages.length || c.pages.length > 12) throw new Error('Neplatné rozložení.');
  const used = new Set();
  const own = (x) => { if (used.has(x.id)) x.id = uid(); used.add(x.id); return x; };
  return {
    home: cleanHome(c.home ?? usualHome),
    pages: c.pages.map((p) => {
      if (!Array.isArray(p?.buttons) || p.buttons.length > 60) throw new Error('Neplatné rozložení.');
      const cols = Number.isInteger(p.cols) && p.cols >= 2 && p.cols <= 8 ? { cols: p.cols } : {};
      return own({ id: isId(p.id) ? p.id : uid(), name: String(p.name ?? '').trim().slice(0, 20) || 'Stránka', ...cols, ...cleanApps(p), buttons: p.buttons.map((b) => own(cleanButton(b))) });
    }),
  };
}

// What is still good in a damaged layout: one bad button must not take the others with it.
function salvage(c) {
  const good = (b) => { try { cleanButton(b); return true; } catch { return false; } };
  const pages = (Array.isArray(c?.pages) ? c.pages : []).filter((p) => Array.isArray(p?.buttons)).slice(0, 12)
    .map((p) => ({ ...p, buttons: p.buttons.filter(good).slice(0, 60) }));
  return pages.length ? cleanConfig({ ...c, pages }) : null;
}

// The page for VS Code: git above, and the shortcuts VS Code has from the start on every keyboard.
const CODE_KEYS = { 'Ctrl+P': 'Najít soubor', 'Ctrl+Shift+P': 'Příkazy', 'Ctrl+Shift+F': 'Hledat všude', 'Ctrl+Shift+G': 'Git', 'Ctrl+J': 'Terminál', 'Ctrl+Shift+E': 'Soubory',
  'Ctrl+S': 'Uložit', 'Shift+Alt+F': 'Srovnat kód', F2: 'Přejmenovat', F12: 'Na definici', F5: 'Spustit', 'Ctrl+B': 'Boční lišta' };
const codePage = ({ id, name }) => ({ name: 'VS Code', git: true, apps: [{ id, name }], buttons: Object.entries(CODE_KEYS).map(([keys, label]) => ({ label, type: 'keys', keys })) });

function defaultConfig(apps) {
  const code = apps.find((a) => a.name === 'Visual Studio Code');
  const app = (label, ...names) => {
    for (const n of names) {
      const a = apps.find((x) => x.name === n);
      if (a) return { id: uid(), label, type: 'app', appId: a.id };
    }
    return null;
  };
  const act = (label, action) => ({ id: uid(), label, type: 'action', action });
  const url = (label, u) => ({ id: uid(), label, type: 'url', url: u });
  return cleanConfig({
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
      ...(code ? [codePage(code)] : []),
    ],
  });
}

// ---------- Storage ----------
// Every change names the version it was made from. An older one is refused, or it would wipe out what another device has changed since.
function createConfig(file, log = console.error) {
  let config = null, rev = '';
  const use = (next) => { config = next; rev = hash(JSON.stringify(next)).slice(0, 12); };
  const view = () => ({ rev, config });
  return {
    get: () => config,
    rev: () => rev,
    view,
    find: (id) => config.pages.flatMap((p) => p.buttons).find((b) => b.id === id),
    load(apps) {
      if (fs.existsSync(file)) {
        const text = fs.readFileSync(file, 'utf8');
        let saved = null;
        try {
          saved = JSON.parse(text);
          use(cleanConfig(saved));
          if (JSON.stringify(saved) !== JSON.stringify(config)) writeJson(file, config);
          return;
        } catch (e) {
          const backup = setAside(file), rest = salvage(saved);
          log(`Rozložení tlačítek je poškozené (${e.message}). ${rest ? 'Vadná tlačítka jsem vynechal.' : 'Začínám s výchozím.'} Záloha: ${backup}`);
          if (rest) { use(rest); writeJson(file, rest); return; }
        }
      }
      use(defaultConfig(apps));
      // Without the list of apps most buttons are missing, so the next start may try again.
      if (apps.length) writeJson(file, config);
    },
    // Layouts put aside as damaged. Their pictures are still needed when somebody repairs them.
    aside: () => asideOf(file).join('\n'),
    save(next, from) {
      if (from !== rev) throw problem(409, 'Panel se mezitím změnil na jiném zařízení.', view());
      const clean = cleanConfig(next, config.home);
      writeJson(file, clean);
      use(clean);
      return view();
    },
  };
}

module.exports = { VK, parseKeys, ACTION_IDS, IMAGE_ID, SNOWFLAKE, SOUND, WIDGETS, RAIL, cleanButton, cleanConfig, codePage, defaultConfig, createConfig };
