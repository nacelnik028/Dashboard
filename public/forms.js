'use strict';
// Shared by the panel and the editor on the PC: how a button looks, the form that edits it and the settings form.
const ACTION_NAMES = {
  playpause: 'Přehrát / pozastavit', next: 'Další skladba', prev: 'Předchozí skladba', mute: 'Ztlumit zvuk', volup: 'Hlasitěji', voldown: 'Tišeji',
  mic: 'Ztlumit mikrofon', discordMute: 'Discord: ztlumit se', discordDeaf: 'Discord: vypnout zvuk', discordLeave: 'Discord: odejít z hovoru',
  discordCamera: 'Discord: kamera', discordShare: 'Discord: sdílení',
  snip: 'Výstřižek obrazovky', screenshot: 'Uložit snímek obrazovky', record: 'Nahrávat hru', desktop: 'Zobrazit plochu', taskview: 'Přehled oken',
  taskmgr: 'Správce úloh', lock: 'Zamknout PC', screenoff: 'Zhasnout monitory', sleep: 'Uspat PC', restart: 'Restartovat PC', shutdown: 'Vypnout PC',
};
const ACTION_ICONS = { playpause: 'play', mute: 'speakerOff', discordMute: 'micOff', discordDeaf: 'phonesOff', discordLeave: 'leave', discordCamera: 'camera', discordShare: 'share' };
const KINDS = { app: 'Aplikace', url: 'Web', action: 'Funkce', keys: 'Zkratka', text: 'Text', series: 'Série', voice: 'Hovor', sound: 'Zvuk' };
const COLORS = ['', '#ff7d5c', '#f2b13c', '#8fd06a', '#3fc1a5', '#4aa8f0', '#8f8cf5', '#e07bd0', '#f0566f', '#8a939c'];
const EMOJIS = ['🎮', '🎧', '🎵', '🎬', '📺', '💬', '📁', '📝', '📚', '🧮', '💻', '🌐', '🔥', '⭐', '❤️', '🚀', '⚡', '🏠', '🌙', '☕', '🎯', '🏆', '🔒', '🧹'];
const PAGES = { home: ['Domů', 'home'], mixer: ['Zvuk', 'sliders'], perf: ['Výkon', 'pulse'], discord: ['Discord', 'discord'], remote: ['Ovládání', 'pointer'], timer: ['Časovač', 'timer'] };

let config = null, settings = null;
// Each page fills in what should happen after a change in the forms.
const hooks = { draft() {}, settings() {} };
const findButton = (id) => config.pages.flatMap((p) => p.buttons).find((b) => b.id === id);
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

// ---------- Colours of the panel ----------
const THEMES = {
  music: ['Podle hudby', null], sky: ['Podle denní doby', null],
  coral: ['Korál', ['#ff7d5c', '#d6496f', '#6a3f8f']], honey: ['Med', ['#f2b13c', '#c96a2b', '#6b3f5c']],
  sage: ['Šalvěj', ['#7fc08a', '#3f8f86', '#3b5a7a']], lagoon: ['Laguna', ['#3fc1c9', '#2f7fbf', '#354a9c']],
  iris: ['Kosatec', ['#8f8cf5', '#b36fd6', '#3f5fb5']], rose: ['Růže', ['#f58fb0', '#b85a9e', '#4f4a9a']],
  graphite: ['Grafit', ['#9aa3ad', '#6f7883', '#4c545e']],
};
function skyColors(h = new Date().getHours()) {
  if (h < 5 || h >= 21) return ['#6f86e8', '#31508f', '#3a2f6b'];
  if (h < 8) return ['#ff9f7a', '#c96a9a', '#4f6fc0'];
  if (h < 16) return ['#5fb4f2', '#3f86d0', '#3fa7a0'];
  return ['#ff8a5c', '#b84f7f', '#4a3f95'];
}

// ---------- Looks of a button ----------
const isGame = (b) => b.type === 'app' && /^steam:\/\/rungameid\/\d+$/.test(b.appId || '');
function face(b) {
  if (b.emoji) return el('span', 'glyph emoji', b.emoji);
  if (b.type === 'keys') return el('span', 'glyph combo', b.keys);
  const name = b.type === 'action' ? ACTION_ICONS[b.action] || b.action : { voice: 'voice', text: 'text', series: 'series', sound: 'horn' }[b.type] || 'web';
  return el('span', 'glyph', svg(name));
}
// The pictures a button can show, best first: its own one, the game's cover from Steam, the program's icon.
function pictures(b) {
  const list = [];
  if (b.image) list.push(['/api/image?id=' + b.image, b.look !== 'icon']);
  else if (b.emoji) return list;
  else if (isGame(b) && b.look !== 'icon') list.push(['/api/cover?app=' + encodeURIComponent(b.appId), true]);
  if (b.type === 'sound' && b.emojiId) list.push(['/api/emoji?id=' + b.emojiId, false]);
  if (b.type === 'app' && b.appId) list.push(['/api/icon?v=2&app=' + encodeURIComponent(b.appId), false]);
  return list;
}
// Fills a tile with the button's looks; the colour comes from its icon unless the user picked one.
function dress(k, b) {
  const name = el('span', 'name', b.label);
  k.style.removeProperty('--tint');
  k.style.removeProperty('--flat');
  k.classList.remove('cover', 'flat');
  if (b.color) k.style.setProperty('--tint', b.color);
  const [first, ...rest] = pictures(b);
  if (!first) return k.replaceChildren(face(b), name);
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  const show = ([src, full]) => {
    img.onload = () => {
      if (full || b.color) return;
      const flat = plateColor(img), c = pictureColors(img)[0];
      if (flat) { k.style.setProperty('--flat', flat); k.classList.add('flat'); } else if (c) k.style.setProperty('--tint', c);
    };
    img.onerror = () => {
      k.classList.remove('cover');
      if (rest.length) show(rest.shift()); else img.replaceWith(face({ type: b.type === 'sound' ? 'sound' : 'url' }));
    };
    k.classList.toggle('cover', full);
    img.style.objectPosition = full ? `50% ${b.focus ?? 35}%` : '';
    img.src = src;
  };
  k.replaceChildren(img, name);
  show(first);
}

// ---------- Button form ----------
let apps = null, guilds = null, draft = null;

$('fTypes').append(...Object.entries(KINDS).map(([v, n]) => {
  const i = el('input'); i.type = 'radio'; i.name = 'type'; i.value = v;
  return el('label', '', i, el('span', '', n));
}));
$('fColors').append(...COLORS.map((c) => {
  const b = el('button', c ? '' : 'auto', c ? '' : 'Auto');
  b.dataset.color = c;
  if (c) { b.style.setProperty('--swatch', c); b.setAttribute('aria-label', 'Barva ' + c); }
  b.onclick = () => { draft.color = c; touchDraft(); };
  return b;
}));
$('fEmojis').append(...['', ...EMOJIS].map((m) => {
  const b = el('button', m ? '' : 'auto', m || 'Bez');
  b.dataset.emoji = m;
  b.onclick = () => { draft.emoji = m; if (m) draft.image = ''; touchDraft(); };
  return b;
}));
$('fKeyChips').append(...['Ctrl', 'Shift', 'Alt', 'Win', 'Enter', 'Esc', 'Tab', 'F5', 'F11'].map((k) => {
  const b = el('button', 'chip', k);
  b.onclick = () => { const f = $('fKeys'); f.value = f.value.trim() ? f.value.replace(/\+?\s*$/, '+') + k : k; draft.keys = f.value; touchDraft(); };
  return b;
}));
$('fActions').append(...Object.entries(ACTION_NAMES).map(([a, name]) => {
  const b = el('button', '', svg(ACTION_ICONS[a] || a), el('span', '', name));
  b.dataset.action = a;
  b.setAttribute('role', 'option');
  b.onclick = () => { autoName(ACTION_NAMES[draft.action], name); draft.action = a; touchDraft(); };
  return b;
}));
$('fLooks').append(...[['', 'Přes celé tlačítko'], ['icon', 'Jako ikona']].map(([v, name]) => {
  const b = el('button', '', name);
  b.value = v;
  b.onclick = () => { draft.look = v; touchDraft(); };
  return b;
}));
const focusSlider = slider($('fFocus'), { onInput: (v) => { draft.focus = v; const i = $('preview').querySelector('img'); if (i) i.style.objectPosition = `50% ${v}%`; hooks.draft(); } });

// Fills the name in unless the user has written their own.
function autoName(old, name) {
  const f = $('fLabel');
  if (!f.value.trim() || f.value === (old || '').slice(0, 30)) f.value = draft.label = name.slice(0, 30);
}
function touchDraft() { paintDraft(); hooks.draft(); }
function paintDraft() {
  dress($('preview'), { ...draft, label: draft.label || 'Název' });
  $('preview').classList.toggle('call', draft.type === 'voice');
  for (const b of $('fColors').children) b.setAttribute('aria-pressed', b.dataset.color === (draft.color || ''));
  for (const b of $('fEmojis').children) b.setAttribute('aria-pressed', b.dataset.emoji === (draft.emoji || ''));
  for (const b of $('fActions').children) b.setAttribute('aria-selected', b.dataset.action === draft.action);
  for (const b of $('fLooks').children) b.setAttribute('aria-pressed', b.value === (draft.look || ''));
  $('fImageOff').hidden = !draft.image;
  $('fLook').hidden = !draft.image && (!isGame(draft) || !!draft.emoji);
  $('fFocusRow').hidden = draft.look === 'icon';
  if (!focusSlider.held) focusSlider.set(draft.focus ?? 35);
  $('fSteps').replaceChildren(...draft.steps.map((s, i) => {
    const b = el('button', 'chip', s.wait ? `počkat ${s.wait} s` : findButton(s.button)?.label || 'smazané tlačítko', el('span', 'x', '×'));
    b.setAttribute('aria-label', 'Odebrat krok ' + b.firstChild.textContent);
    b.onclick = () => { draft.steps.splice(i, 1); touchDraft(); };
    return el('li', '', b);
  }));
}
function showType() {
  draft.type = document.querySelector('[name=type]:checked').value;
  for (const e of document.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== draft.type;
  if (draft.type === 'app') listApps();
  if (draft.type === 'voice') showVoiceFields(draft);
  if (draft.type === 'sound') showSoundFields();
  if (draft.type === 'series') {
    const all = config.pages.flatMap((p) => p.buttons).filter((b) => b.type !== 'series' && b.id !== draft.id);
    const add = (step) => () => { if (draft.steps.length < 12) { draft.steps.push(step); touchDraft(); } };
    const pause = el('button', '', svg('timer'), el('span', '', 'Počkat 2 s'));
    pause.onclick = add({ wait: 2 });
    $('fSources').replaceChildren(pause, ...all.map((b) => { const e = el('button', '', svg('add'), el('span', '', b.label)); e.onclick = add({ button: b.id }); return e; }));
  }
  paintDraft();
}
$('fTypes').addEventListener('change', () => { showType(); hooks.draft(); });
$('fLabel').addEventListener('input', () => { draft.label = $('fLabel').value; const n = $('preview').querySelector('.name'); if (n) n.textContent = draft.label || 'Název'; hooks.draft(); });
$('fKeys').addEventListener('input', () => { draft.keys = $('fKeys').value; touchDraft(); });
for (const [id, key] of [['fUrl', 'url'], ['fText', 'text']]) $(id).addEventListener('input', () => { draft[key] = $(id).value; hooks.draft(); });

async function listApps() {
  if (!apps) {
    $('appList').textContent = 'Načítám aplikace…';
    try { apps = await api('GET', '/api/apps'); } catch { $('appList').textContent = 'Aplikace se nepodařilo načíst.'; return; }
  }
  const q = plain($('fSearch').value.trim());
  const hits = apps.filter((a) => plain(a.name).includes(q));
  $('appList').replaceChildren(...hits.map((a) => {
    const o = el('button', '', a.name);
    o.setAttribute('role', 'option');
    o.setAttribute('aria-selected', a.id === draft.appId);
    o.onclick = () => {
      autoName(apps.find((x) => x.id === draft.appId)?.name, a.name);
      draft.appId = a.id;
      for (const s of $('appList').children) s.setAttribute('aria-selected', s === o);
      touchDraft();
    };
    return o;
  }));
  if (!hits.length) $('appList').textContent = 'Nic takového na PC není.';
  const on = $('appList').querySelector('[aria-selected=true]');
  if (on) $('appList').scrollTop = on.offsetTop - $('appList').offsetTop - $('appList').clientHeight / 2;
}
$('fSearch').addEventListener('input', listApps);

async function fillChannels(select, guild, chosen) {
  select.replaceChildren();
  if (!guild) return;
  const list = await api('GET', '/api/discord/channels?guild=' + guild);
  select.append(...list.map((c) => new Option(c.name, c.id, false, c.id === chosen)));
  Object.assign(draft, { guild, channel: select.value });
}
async function showVoiceFields(b) {
  let ready = true;
  try { guilds ??= await api('GET', '/api/discord/guilds'); } catch { ready = false; }
  $('fVoiceOff').hidden = ready;
  $('fVoice').hidden = !ready;
  if (!ready) return;
  const g = $('fGuild');
  g.replaceChildren(...guilds.map((x) => new Option(x.name, x.id, false, x.id === b.guild)));
  await fillChannels($('fChannel'), g.value, b.channel).catch(fail);
}
$('fGuild').onchange = () => fillChannels($('fChannel'), $('fGuild').value).then(() => hooks.draft()).catch(fail);
$('fChannel').onchange = () => { draft.channel = $('fChannel').value; hooks.draft(); };

// ---------- Soundboard ----------
let sounds = null;
async function loadSounds() { return (sounds = await api('GET', '/api/discord/sounds')); }
// Servers that have some sounds; the ones that come with Discord are last.
function soundSources() {
  const all = new Map(sounds.map((s) => [s.from, s.guild]));
  return [...all].sort((a, b) => (a[0] === '0') - (b[0] === '0') || a[1].localeCompare(b[1], 'cs'));
}
function soundFace(s) {
  if (!s.emojiId) return s.emoji ? el('span', 'emo', s.emoji) : svg('horn');
  const img = new Image();
  img.alt = '';
  img.loading = 'lazy';
  img.onerror = () => img.replaceWith(svg('horn'));
  img.src = '/api/emoji?id=' + s.emojiId;
  return img;
}
async function showSoundFields() {
  let ready = true;
  try { await loadSounds(); } catch { ready = false; }
  $('fSoundOff').hidden = ready;
  $('fSound').hidden = !ready;
  if (!ready) return;
  const from = $('fSoundFrom'), sources = soundSources();
  from.replaceChildren(...sources.map(([id, name]) => new Option(name, id, false, id === draft.from)));
  listSounds();
}
function listSounds() {
  $('fSounds').replaceChildren(...sounds.filter((s) => s.from === $('fSoundFrom').value).map((s) => {
    const b = el('button', '', soundFace(s), el('span', '', s.name));
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', s.id === draft.sound);
    b.onclick = () => {
      const old = sounds.find((x) => x.id === draft.sound);
      autoName(old?.name, s.name);
      // The sound brings its own emoji, unless the user has picked another one.
      if (!draft.emoji || draft.emoji === old?.emoji) draft.emoji = draft.image ? '' : s.emoji;
      Object.assign(draft, { sound: s.id, from: s.from, emojiId: s.emojiId });
      for (const x of $('fSounds').children) x.setAttribute('aria-selected', x === b);
      touchDraft();
    };
    return b;
  }));
}
$('fSoundFrom').onchange = listSounds;

// Big photos would only slow the tablet down, so they are made smaller before they are sent.
$('fImage').addEventListener('change', async () => {
  const file = $('fImage').files[0];
  $('fImage').value = '';
  if (!file) return;
  try {
    const pic = await createImageBitmap(file).catch(() => { throw new Error('Tenhle soubor nejde otevřít jako obrázek.'); });
    const scale = Math.min(1, 640 / Math.max(pic.width, pic.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(pic.width * scale)); c.height = Math.max(1, Math.round(pic.height * scale));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(pic, 0, 0, c.width, c.height);
    const blob = await new Promise((done) => c.toBlob(done, 'image/webp', .9));
    const res = await fetch('/api/image', { method: 'POST', headers: { 'X-Deck': '1' }, body: blob });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    draft.image = data.id;
    draft.emoji = '';
    // A picture with see-through parts is a logo, everything else looks best across the whole tile.
    draft.look = seeThrough(g, c) ? 'icon' : '';
    touchDraft();
  } catch (e) { fail(e); }
});
function seeThrough(g, c) {
  const at = (x, y) => g.getImageData(x, y, 1, 1).data[3];
  return [[0, 0], [c.width - 1, 0], [0, c.height - 1], [c.width - 1, c.height - 1]].filter(([x, y]) => at(x, y) < 40).length > 1;
}
$('fImageOff').onclick = () => { draft.image = ''; draft.look = ''; touchDraft(); };

function startForm(b) {
  draft = { type: 'app', label: '', appId: '', url: '', keys: '', action: 'playpause', text: '', steps: [], sound: '', from: '', emojiId: '', color: '', emoji: '', image: '', look: '', ...structuredClone(b || {}) };
  $('fLabel').value = draft.label;
  $('fUrl').value = draft.url;
  $('fKeys').value = draft.keys;
  $('fText').value = draft.text;
  $('fSearch').value = '';
  document.querySelector(`[name=type][value=${draft.type}]`).checked = true;
}
// The button as the form describes it; what is missing comes back as an error for the user.
function readForm() {
  const { type, id, color, emoji, image, look, focus } = draft;
  const b = { label: $('fLabel').value, type, color, emoji, image, look, ...(id ? { id } : {}), ...(focus === undefined ? {} : { focus }) };
  if (type === 'app') {
    if (!draft.appId) throw new Error('Vyber aplikaci ze seznamu.');
    b.appId = draft.appId;
  }
  if (type === 'url') { const u = $('fUrl').value.trim(); b.url = /^[a-z]+:\/\//i.test(u) || !u ? u : 'https://' + u; }
  if (type === 'keys') b.keys = $('fKeys').value;
  if (type === 'text') b.text = $('fText').value;
  if (type === 'series') b.steps = draft.steps;
  if (type === 'voice') {
    b.guild = $('fGuild').value;
    b.channel = $('fChannel').value;
    b.label ||= $('fChannel').selectedOptions[0]?.text.slice(0, 30) || '';
  }
  if (type === 'sound') {
    if (!draft.sound) throw new Error('Vyber zvuk ze seznamu.');
    Object.assign(b, { sound: draft.sound, from: draft.from, emojiId: draft.emojiId });
  }
  if (type === 'action') { b.action = draft.action; b.label ||= ACTION_NAMES[b.action].slice(0, 30); }
  return b;
}

// ---------- Settings form ----------
async function change(patch) {
  const before = settings;
  try { settings = await api('PUT', '/api/settings', { ...settings, ...patch }); paintSettings(); hooks.settings(before); } catch (e) { fail(e); }
}
function choices(box, list, key) {
  box.replaceChildren(...list.map(([v, name]) => { const b = el('button', '', name); b.value = v; b.onclick = () => change({ [key]: v }); return b; }));
}
choices($('sAmbient'), [[0, 'Nikdy'], [3, '3 min'], [5, '5 min'], [10, '10 min'], [20, '20 min'], [30, '30 min']], 'ambient');
choices($('sKeyboard'), [['auto', 'Automaticky'], ['on', 'Vždy'], ['off', 'Nikdy']], 'keyboard');
choices($('sNotify'), [['full', 'Celá'], ['name', 'Jen aplikace'], ['off', 'Vypnout']], 'notify');
$('sThemes').append(...Object.entries(THEMES).map(([id, [name, colors]]) => {
  const b = el('button', '', el('i'), el('span', '', name));
  b.value = id;
  (colors || (id === 'sky' ? skyColors() : ['#f2b13c', '#e07bd0', '#4aa8f0'])).forEach((c, i) => b.style.setProperty('--c' + (i + 1), c));
  b.onclick = () => change({ theme: id });
  return b;
}));
function paintSettings() {
  for (const [box, v] of [['sAmbient', settings.ambient], ['sKeyboard', settings.keyboard], ['sNotify', settings.notify], ['sThemes', settings.theme]]) {
    for (const b of $(box).children) b.setAttribute('aria-pressed', b.value === String(v));
  }
  $('sCityNow').hidden = !settings.city;
  $('sCityName').textContent = settings.city?.name || '';
  $('sAppsWrap').hidden = settings.notify === 'off' || !$('sApps').children.length;
}
// Programs that have a notification on the PC now, and those already silenced.
async function listNoticeApps() {
  const { access, apps: list } = await api('GET', '/api/notices/apps');
  $('sNoticeOff').hidden = access;
  $('sApps').replaceChildren(...list.map((a) => {
    const b = el('button', 'chip', a.name || a.id);
    const off = settings.muted.some((m) => m.id === a.id);
    b.setAttribute('aria-pressed', !off);
    b.onclick = async () => { await change({ muted: off ? settings.muted.filter((m) => m.id !== a.id) : [...settings.muted, a] }); listNoticeApps().catch(fail); };
    return b;
  }));
  paintSettings();
}
$('sCityOff').onclick = () => change({ city: null });
let cityWait;
$('sCity').addEventListener('input', () => {
  clearTimeout(cityWait);
  const q = $('sCity').value.trim();
  $('sCities').hidden = true;
  if (q.length < 2) return;
  cityWait = setTimeout(async () => {
    try {
      const list = await api('GET', '/api/cities?q=' + encodeURIComponent(q));
      if ($('sCity').value.trim() !== q) return;
      $('sCities').hidden = false;
      $('sCities').replaceChildren(...list.map((c) => {
        const b = el('button', '', el('span', '', c.name), el('span', 'soft', c.area));
        b.onclick = () => { $('sCity').value = ''; $('sCities').hidden = true; change({ city: c }); };
        return b;
      }));
      if (!list.length) $('sCities').textContent = 'Takové město neznám.';
    } catch (e) { fail(e); }
  }, 450);
});
