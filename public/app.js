'use strict';
const $ = (id) => document.getElementById(id);

const ICONS = {
  prev: '<path d="M18 6 9 12l9 6zM6 6v12"/>',
  next: '<path d="m6 6 9 6-9 6zM18 6v12"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path d="M8.5 6v12M15.5 6v12"/>',
  speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  speakerOff: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  micOff: '<path d="M9 9v2a3 3 0 0 0 5 2.2M15 10.5V6a3 3 0 0 0-5.7-1.3M5.5 11.5A6.5 6.5 0 0 0 16.300 16.400M18.500 11.500a6.500 6.500 0 0 1-.4 2.200M12 18v3M4 4l16 16"/>',
  snip: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M9 12h6M12 9v6"/>',
  desktop: '<rect x="3" y="4.500" width="18" height="12" rx="1.500"/><path d="M9 20h6M12 16.500V20"/>',
  taskmgr: '<path d="M3 13h4l2.500-7 4 12 2.500-5H21"/>',
  lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  phones: '<path d="M4 15v-2.500a8 8 0 0 1 16 0V15"/><rect x="3.500" y="14" width="4" height="6" rx="1.500"/><rect x="16.500" y="14" width="4" height="6" rx="1.500"/>',
  phonesOff: '<path d="M4 15v-2.500a8 8 0 0 1 2-5.300M9 5.100A8 8 0 0 1 20 12.500V15M4 4l16 16"/><rect x="3.500" y="14" width="4" height="6" rx="1.500"/><path d="M16.500 16.500v2a1.500 1.500 0 0 0 1.500 1.500"/>',
  leave: '<path d="M3 14.500c-.6-1.200-.4-2.800.8-3.700 4.700-3.700 11.700-3.700 16.400 0 1.200.9 1.400 2.500.8 3.700l-.6 1c-.3.500-.9.700-1.400.5l-2.700-1a1.200 1.200 0 0 1-.8-1.100v-1.700a11 11 0 0 0-7 0v1.700c0 .5-.3.900-.8 1.100l-2.700 1c-.5.200-1.100 0-1.400-.5z"/>',
  voice: '<path d="M5 10v4M9 6.500v11M13 9v6M17 4.500v15M21 10v4"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
};
const ACTION_NAMES = {
  playpause: 'Přehrát / pozastavit', next: 'Další skladba', prev: 'Předchozí skladba', mute: 'Ztlumit zvuk',
  mic: 'Ztlumit mikrofon', snip: 'Výstřižek obrazovky', desktop: 'Zobrazit plochu', taskmgr: 'Správce úloh', lock: 'Zamknout PC',
  discordMute: 'Discord: ztlumit se', discordDeaf: 'Discord: vypnout zvuk', discordLeave: 'Discord: odejít z hovoru',
};
const ACTION_ICONS = { playpause: 'play', mute: 'speakerOff', discordMute: 'micOff', discordDeaf: 'phonesOff', discordLeave: 'leave' };

const svg = (name) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
};
function setIcon(el, name) {
  if (el.dataset.now === name) return;
  el.dataset.now = name;
  el.replaceChildren(svg(name));
}

async function api(method, url, body) {
  const res = await fetch(url, {
    method, headers: { 'X-Deck': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.error === 'pair') { showPair(); throw new Error('pair'); }
  if (!res.ok) throw new Error(data.error || 'Nepovedlo se.');
  return data;
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}
const fail = (e) => { if (e.message !== 'pair') toast(e instanceof TypeError || e.name === 'TimeoutError' ? 'PC neodpovídá.' : e.message); };

// ---------- Pairing ----------
function showPair() {
  $('deck').hidden = true;
  stream?.close();
  $('offline').hidden = true;
  $('pair').hidden = false;
  $('pin').focus();
}
// A pasted PIN may carry spaces; maxlength would cut a digit off before they could be removed.
$('pin').addEventListener('input', () => {
  const clean = $('pin').value.replace(/\D/g, '').slice(0, 6);
  if (clean !== $('pin').value) $('pin').value = clean;
});
// On-screen digits: a tablet without a keyboard still has to enter the PIN.
for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '←']) {
  const b = document.createElement(d ? 'button' : 'span');
  if (d) {
    b.type = 'button';
    b.textContent = d;
    if (d === '←') b.setAttribute('aria-label', 'Smazat číslici');
    b.onclick = () => { const p = $('pin'); p.value = d === '←' ? p.value.slice(0, -1) : (p.value + d).slice(0, 6); };
  }
  $('pad').append(b);
}
$('pair').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('pairError').textContent = '';
  try { await api('POST', '/api/pair', { pin: $('pin').value.trim() }); await open(); }
  catch (e) { $('pairError').textContent = e instanceof TypeError ? 'PC neodpovídá.' : e.message; $('pin').select(); }
});

// ---------- Keys ----------
let config = null, page = 0, editing = false, live = {};

// Tint each key with the main colour of its icon.
function tint(img, key) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 24;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    let r = 0, gr = 0, b = 0, w = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]);
      const s = ((max - min) / 255) ** 2;
      r += d[i] * s; gr += d[i + 1] * s; b += d[i + 2] * s; w += s;
    }
    if (w > 4) key.style.setProperty('--tint', `color-mix(in oklab, rgb(${r / w} ${gr / w} ${b / w}) 34%, #1d2b36)`);
  } catch { /* keep the neutral key */ }
}

function face(b) {
  const wrap = document.createElement('span');
  if (b.type === 'keys') { wrap.className = 'combo'; wrap.textContent = b.keys; return wrap; }
  wrap.className = 'glyph';
  if (b.type === 'action') wrap.append(svg(ACTION_ICONS[b.action] || b.action));
  else wrap.append(svg(b.type === 'voice' ? 'voice' : 'web'));
  return wrap;
}

function renderTabs() {
  $('tabs').replaceChildren(...config.pages.map((p, i) => {
    const t = document.createElement('button');
    t.textContent = p.name;
    if (i === page) t.setAttribute('aria-current', 'page');
    t.onclick = () => { if (i === page && editing) return editPage(i); page = i; render(); };
    return t;
  }));
  const d = document.createElement('button');
  d.textContent = 'Discord';
  if (page === 'discord') d.setAttribute('aria-current', 'page');
  d.onclick = () => { page = 'discord'; editing = false; render(); };
  $('tabs').append(d);
  $('edit').hidden = page === 'discord';
  if (editing && config.pages.length < 12) {
    const t = document.createElement('button');
    t.textContent = 'Přidat stránku';
    t.onclick = () => editPage(-1);
    $('tabs').append(t);
  }
  $('edit').textContent = editing ? 'Hotovo' : 'Upravit';
}

function render() {
  if (page !== 'discord') page = Math.min(page, config.pages.length - 1);
  renderTabs();
  $('keys').hidden = page === 'discord';
  $('discord').hidden = page !== 'discord';
  if (page === 'discord') return paintPage();
  $('keys').classList.toggle('editing', editing);
  const list = config.pages[page].buttons.map((b, i) => {
    const k = document.createElement('button');
    k.className = 'key';
    k.dataset.id = b.id;
    if (b.type === 'action') k.dataset.act = b.action;
    if (b.type === 'voice') { k.dataset.channel = b.channel; k.classList.add('call'); }
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = b.label;
    if (b.type === 'app') {
      const img = new Image();
      img.alt = '';
      img.onload = () => tint(img, k);
      img.onerror = () => img.replaceWith(face({ type: 'url' }));
      img.src = '/api/icon?app=' + encodeURIComponent(b.appId);
      k.append(img, name);
    } else k.append(face(b), name);
    k.onclick = () => (editing ? editButton(i) : press(b, k));
    return k;
  });
  if (editing) {
    const add = document.createElement('button');
    add.className = 'key add';
    const g = document.createElement('span'); g.className = 'glyph'; g.append(svg('add'));
    const n = document.createElement('span'); n.className = 'name'; n.textContent = 'Přidat';
    add.append(g, n);
    add.onclick = () => editButton(-1);
    list.push(add);
  } else if (!list.length) {
    const p = document.createElement('p');
    p.className = 'empty';
    p.textContent = 'Stránka je prázdná. Tlačítka přidáš přes Upravit.';
    list.push(p);
  }
  $('keys').replaceChildren(...list);
  paintKeys();
}

async function press(b, el) {
  el.classList.add('down');
  setTimeout(() => el.classList.remove('down'), 140);
  try { await api('POST', '/api/press', { id: b.id }); poll(); } catch (e) { fail(e); }
}

function paintKeys() {
  for (const k of document.querySelectorAll('.key[data-channel]')) k.classList.toggle('joined', dc.channel?.id === k.dataset.channel);
  for (const k of document.querySelectorAll('.key[data-act]')) {
    k.classList.toggle('off', (k.dataset.act === 'mic' && live.mic === 'muted') || (k.dataset.act === 'mute' && !!live.muted)
      || (k.dataset.act === 'discordMute' && !!dc.mute) || (k.dataset.act === 'discordDeaf' && !!dc.deaf));
  }
}

$('edit').onclick = () => { editing = !editing; render(); };

async function save(next) { config = await api('PUT', '/api/config', next); render(); }
const copy = () => structuredClone(config);

// ---------- Button editor ----------
let apps = null, current = -1, chosenApp = '';
for (const [v, n] of Object.entries(ACTION_NAMES)) $('fAction').append(new Option(n, v));

function showType() {
  const type = document.querySelector('[name=type]:checked').value;
  for (const el of document.querySelectorAll('[data-for]')) el.hidden = el.dataset.for !== type;
  if (type === 'app') listApps();
  if (type === 'voice') showVoiceFields(current >= 0 ? config.pages[page].buttons[current] : null);
}
document.querySelector('.types').addEventListener('change', showType);

async function listApps() {
  if (!apps) {
    $('appList').textContent = 'Načítám aplikace…';
    try { apps = await api('GET', '/api/apps'); } catch (e) { $('appList').textContent = 'Aplikace se nepodařilo načíst.'; return; }
  }
  const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const q = plain($('fSearch').value.trim());
  const hits = apps.filter((a) => plain(a.name).includes(q));
  $('appList').replaceChildren(...hits.map((a) => {
    const o = document.createElement('button');
    o.type = 'button';
    o.textContent = a.name;
    o.setAttribute('role', 'option');
    o.setAttribute('aria-selected', a.id === chosenApp);
    o.onclick = () => {
      const old = apps.find((x) => x.id === chosenApp);
      if (!$('fLabel').value.trim() || $('fLabel').value === old?.name) $('fLabel').value = a.name.slice(0, 30);
      chosenApp = a.id;
      for (const s of $('appList').children) s.setAttribute('aria-selected', s === o);
    };
    return o;
  }));
  if (!hits.length) $('appList').textContent = 'Nic takového na PC není.';
  $('appList').querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' });
}
$('fSearch').addEventListener('input', listApps);

function editButton(i) {
  current = i;
  const b = i >= 0 ? config.pages[page].buttons[i] : { type: 'app', label: '' };
  $('editTitle').textContent = i >= 0 ? 'Upravit tlačítko' : 'Nové tlačítko';
  $('fLabel').value = b.label;
  $('fUrl').value = b.url || '';
  $('fKeys').value = b.keys || '';
  $('fAction').value = b.action || 'playpause';
  $('fSearch').value = '';
  chosenApp = b.appId || '';
  $('editError').textContent = '';
  $('moveRow').hidden = i < 0;
  $('moveL').disabled = i === 0;
  $('moveR').disabled = i === config.pages[page].buttons.length - 1;
  document.querySelector(`[name=type][value=${b.type}]`).checked = true;
  $('editor').showModal();
  showType();
}
$('cancel').onclick = () => $('editor').close();
$('editForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const type = document.querySelector('[name=type]:checked').value;
  const b = { label: $('fLabel').value, type };
  if (current >= 0) b.id = config.pages[page].buttons[current].id;
  if (type === 'app') {
    if (!chosenApp) { $('editError').textContent = 'Vyber aplikaci ze seznamu.'; return; }
    b.appId = chosenApp;
  }
  if (type === 'url') { const u = $('fUrl').value.trim(); b.url = /^[a-z]+:\/\//i.test(u) || !u ? u : 'https://' + u; }
  if (type === 'keys') b.keys = $('fKeys').value;
  if (type === 'voice') {
    b.guild = $('fGuild').value;
    b.channel = $('fChannel').value;
    b.label ||= $('fChannel').selectedOptions[0]?.text.slice(0, 30) || '';
  }
  if (type === 'action') { b.action = $('fAction').value; b.label ||= ACTION_NAMES[b.action]; }
  const next = copy(), list = next.pages[page].buttons;
  if (current >= 0) list[current] = b; else list.push(b);
  try { await save(next); $('editor').close(); } catch (e) { $('editError').textContent = e.message; }
});
async function change(fn) {
  const next = copy();
  fn(next.pages[page].buttons);
  try { await save(next); $('editor').close(); } catch (e) { $('editError').textContent = e.message; }
}
$('moveL').onclick = () => change((l) => l.splice(current - 1, 0, l.splice(current, 1)[0]));
$('moveR').onclick = () => change((l) => l.splice(current + 1, 0, l.splice(current, 1)[0]));
$('remove').onclick = () => change((l) => l.splice(current, 1));

// ---------- Page editor ----------
let currentPage = -1;
function editPage(i) {
  currentPage = i;
  $('pageTitle').textContent = i >= 0 ? 'Upravit stránku' : 'Nová stránka';
  $('pName').value = i >= 0 ? config.pages[i].name : '';
  $('pageRemove').hidden = i < 0 || config.pages.length < 2;
  $('pageError').textContent = '';
  $('pageEditor').showModal();
}
$('pageCancel').onclick = () => $('pageEditor').close();
async function changePage(fn) {
  const next = copy();
  const go = fn(next.pages);
  try { await save(next); page = go; render(); $('pageEditor').close(); } catch (e) { $('pageError').textContent = e.message; }
}
$('pageForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const name = $('pName').value.trim();
  if (!name) { $('pageError').textContent = 'Stránka potřebuje název.'; return; }
  changePage((p) => {
    if (currentPage >= 0) { p[currentPage].name = name; return currentPage; }
    return p.push({ name, buttons: [] }) - 1;
  });
});
$('pageRemove').onclick = () => {
  if (!confirm(`Smazat stránku ${config.pages[currentPage].name} i s tlačítky?`)) return;
  changePage((p) => { p.splice(currentPage, 1); return 0; });
};

// ---------- Fixed controls ----------
for (const el of document.querySelectorAll('[data-icon]')) setIcon(el, el.dataset.icon);
for (const el of document.querySelectorAll('[data-action]')) {
  el.addEventListener('click', async () => {
    try { await api('POST', '/api/action', { action: el.dataset.action }); poll(); } catch (e) { fail(e); }
  });
}

let volTouched = 0, volSending = false, volNext = null;
function paintVolume(v) {
  $('volume').value = v;
  $('volume').style.setProperty('--fill', v + '%');
  $('volNum').textContent = v;
}
$('volume').addEventListener('input', async () => {
  volTouched = Date.now();
  volNext = Number($('volume').value);
  paintVolume(volNext);
  if (volSending) return;
  volSending = true;
  try {
    while (volNext !== null) { const v = volNext; volNext = null; await api('POST', '/api/volume', { value: v }); volTouched = Date.now(); }
  } catch (e) { fail(e); } finally { volSending = false; }
});

// ---------- Live data ----------
const gb = (n) => n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
function meter(id, percent, note, hot) {
  const el = $(id);
  el.hidden = percent == null;
  if (percent == null) return;
  el.querySelector('i').style.transform = `scaleX(${percent / 100})`;
  el.querySelector('.num').textContent = percent + ' %';
  el.querySelector('.note').textContent = note;
  el.classList.toggle('hot', !!hot);
}

function paint(s) {
  live = s;
  const g = s.gpu;
  meter('m-cpu', s.cpu, '', s.cpu >= 90);
  meter('m-gpu', g?.percent, g ? `${g.temp} °C` : '', g?.temp >= 83);
  meter('m-ram', s.ram?.percent, s.ram ? `${gb(s.ram.used)} z ${Math.round(s.ram.total)} GB` : '', s.ram?.percent >= 90);
  meter('m-vram', g ? Math.round(100 * g.used / g.total) : null, g ? `${gb(g.used)} z ${Math.round(g.total)} GB` : '', g && g.used / g.total >= .95);

  $('title').textContent = s.media?.title || 'Nic nehraje';
  $('artist').textContent = s.media?.artist || '';
  setIcon($('play'), s.media?.playing ? 'pause' : 'play');
  const src = s.media?.art ? '/api/art?k=' + s.media.art : '';
  $('art').hidden = !src;
  if (src && $('art').getAttribute('src') !== src) $('art').src = src;

  if (s.volume != null && !volSending && Date.now() - volTouched > 1200) paintVolume(s.volume);
  $('volume').disabled = s.volume == null;
  $('mute').classList.toggle('off', s.muted);
  setIcon($('mute'), s.muted ? 'speakerOff' : 'speaker');
  $('mic').hidden = !s.mic;
  $('mic').classList.toggle('off', s.mic === 'muted');
  setIcon($('micIcon'), s.mic === 'muted' ? 'micOff' : 'mic');
  $('micText').textContent = s.mic === 'muted' ? 'Ztlumený' : 'Mikrofon';
  paintKeys();
}

// Buttons edited on another device show up here without a reload.
let rev = null;
async function syncConfig(next) {
  if (rev === next) return;
  if (rev !== null) {
    if (editing) return;
    config = await api('GET', '/api/config');
    render();
  }
  rev = next;
}

let misses = 0;
async function poll() {
  if ($('deck').hidden || document.hidden) return;
  try { const s = await api('GET', '/api/state'); paint(s); await syncConfig(s.rev); if (stream?.readyState === EventSource.CLOSED) listen(); misses = 0; $('offline').hidden = true; }
  catch (e) { if (e.message !== 'pair' && ++misses >= 2) $('offline').hidden = false; }
}

function tick() {
  const d = new Date();
  $('time').textContent = d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' });
  $('date').textContent = d.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
}

async function open() {
  config = await api('GET', '/api/config');
  $('pair').hidden = true;
  $('deck').hidden = false;
  render();
  listen();
  await poll();
}

initDiscord();
tick();
setInterval(tick, 1000);
setInterval(poll, 1000);
document.addEventListener('visibilitychange', poll);
addEventListener('contextmenu', (e) => { if (!e.target.closest('input')) e.preventDefault(); });
(async function start() {
  try { await open(); } catch (e) {
    if (e.message === 'pair') return;
    $('offline').hidden = false;
    setTimeout(start, 2000);
  }
})();
