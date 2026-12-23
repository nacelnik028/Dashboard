'use strict';
const RISKY = {
  sleep: ['Uspat PC?', 'Panel pak ukáže jen hodiny, dokud PC zase neprobudíš.', 'Uspat'],
  restart: ['Restartovat PC?', 'Ulož si rozdělanou práci.', 'Restartovat'],
  shutdown: ['Vypnout PC?', 'Ulož si rozdělanou práci.', 'Vypnout'],
};
let live = {}, editing = false;
let where = 'home', page = 0;

// Inside the editor on the PC this page is only a live preview: choosing and dragging work, pressing does not.
const studio = parent !== window && new URLSearchParams(location.search).has('studio');
const tellEditor = (msg) => parent.postMessage(msg, location.origin);

// ---------- Colours of the panel ----------
let coverColors = [];
function paintColors() {
  const theme = settings?.theme || 'music';
  let c = THEMES[theme][1] || (theme === 'music' && $('art').hidden === false && coverColors.length ? coverColors : skyColors());
  // One or two colours in a cover are common; the missing ones are its neighbours.
  c = [c[0], c[1] || `color-mix(in oklch, ${c[0]} 70%, #4a4a8c)`, c[2] || `color-mix(in oklch, ${c[0]} 55%, #20304a)`];
  c.forEach((v, i) => document.documentElement.style.setProperty('--c' + (i + 1), v));
  if (studio) tellEditor({ colors: c });
}

// ---------- Pairing ----------
function showPair() {
  $('deck').hidden = true;
  stream?.close();
  $('offline').hidden = true;
  $('pair').hidden = false;
  $('pin').focus();
}
function pinChanged() {
  // A pasted PIN may carry spaces; maxlength would cut a digit off before they could be removed.
  const clean = $('pin').value.replace(/\D/g, '').slice(0, 6);
  if (clean !== $('pin').value) $('pin').value = clean;
}
$('pin').addEventListener('input', pinChanged);
// On-screen digits: a tablet without a keyboard still has to enter the PIN.
for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '←']) {
  const b = el(d ? 'button' : 'span', '', d);
  if (d === '←') b.setAttribute('aria-label', 'Smazat číslici');
  if (d) b.onclick = () => { const p = $('pin'); p.value = d === '←' ? p.value.slice(0, -1) : p.value + d; pinChanged(); };
  $('pad').append(b);
}
$('pair').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('pairError').textContent = '';
  try { await api('POST', '/api/pair', { pin: $('pin').value.trim() }); await open(); }
  catch (e) { $('pairError').textContent = e instanceof TypeError ? 'PC neodpovídá.' : e.message; $('pin').select(); }
});

// ---------- Moving between pages ----------
$('nav').replaceChildren(...Object.entries(PAGES).map(([id, [name, icon]]) => {
  const b = el('button', '', svg(icon), el('span', '', name));
  b.dataset.go = id;
  b.onclick = () => go(id);
  return b;
}));
function go(id) {
  if (editing && id !== 'home') { editing = false; render(); }
  where = id;
  for (const b of $('nav').children) { if (b.dataset.go === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  for (const v of $('views').children) v.hidden = v.id !== 'v-' + id;
  $('deck').dataset.at = id;
  if (id === 'home') { layoutKeys(); showPage(page, false); }
  if (id === 'discord') paintPage();
  if (id === 'mixer') mixLoop();
  if (id === 'perf') openPerf();
  paintTimer();
}
function badge(id, on) { $('nav').querySelector(`[data-go=${id}]`).classList.toggle('badge', on); }

// ---------- Home screen as the user put it together ----------
const WIDGETS = { clock: 'clock', voice: 'voice', player: 'player', gauges: 'gauges', forecast: 'nextHours', notices: 'recent', note: 'noteCard' };
function paintHome() {
  const { side, widgets, gauges, rail, note } = config.home;
  for (const [id, box] of Object.entries(WIDGETS)) { $(box).classList.toggle('gone', !widgets.includes(id)); $(box).dataset.widget = id; }
  $('side').append(...widgets.map((id) => $(WIDGETS[id])));
  $('v-home').classList.toggle('flip', side === 'right');
  $('v-home').classList.toggle('bare', !widgets.length);
  for (const id in G) G[id].off = !gauges.includes(id);
  $('noteCard').textContent = note || 'Poznámku napíšeš v editoru na PC.';
  $('nav').append(...['home', ...rail].map((id) => $('nav').querySelector(`[data-go=${id}]`)));
  for (const b of $('nav').children) b.classList.toggle('gone', b.dataset.go !== 'home' && !rail.includes(b.dataset.go));
  if (where !== 'home' && !rail.includes(where)) go('home');
  paintNotices();
  paintHours();
}
// The player takes what the other cards leave and picks the layout that fits there.
new ResizeObserver(([e]) => { const h = e.borderBoxSize[0].blockSize; if (h) $('player').dataset.fit = h >= 330 ? 'full' : h >= 200 ? 'small' : 'row'; }).observe($('player'));

// ---------- Keys ----------
function renderTabs() {
  const list = config.pages.map((p, i) => {
    const t = el('button', '', p.name);
    t.dataset.page = i;
    if (i === page) t.setAttribute('aria-current', 'page');
    t.onclick = () => { if (i === page && editing && !studio) return editPage(i); showPage(i, !studio); if (studio) tellEditor({ pick: 'page', page: i }); };
    return t;
  });
  if (editing && config.pages.length < 12) {
    const t = el('button', '', '+ Stránka');
    t.onclick = () => editPage(-1);
    list.push(t);
  }
  $('tabs').replaceChildren(...list);
  $('edit').classList.toggle('on', editing);
  $('edit').setAttribute('aria-pressed', editing);
}
function showPage(i, smooth = true) {
  page = Math.max(0, Math.min(i, config.pages.length - 1));
  $('pager').scrollTo({ left: page * $('pager').clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  markTab();
}
function markTab() {
  for (const t of $('tabs').children) {
    if (t.dataset.page === undefined) continue;
    if (Number(t.dataset.page) === page) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  }
}
let settle;
$('pager').addEventListener('scroll', () => {
  clearTimeout(settle);
  settle = setTimeout(() => { if (where !== 'home') return; page = Math.round($('pager').scrollLeft / $('pager').clientWidth) || 0; markTab(); }, 90);
});

function render() {
  page = Math.min(page, config.pages.length - 1);
  paintHome();
  renderTabs();
  $('pager').classList.toggle('editing', editing);
  $('pager').replaceChildren(...config.pages.map((p, pi) => {
    const grid = el('div', 'keys');
    grid.dataset.page = pi;
    grid.dataset.cols = p.cols || '';
    grid.append(...p.buttons.map((b) => {
      const k = el('button', 'key');
      k.dataset.id = b.id;
      if (b.type === 'action') k.dataset.act = b.action;
      if (b.type === 'voice') k.dataset.channel = b.channel;
      if (b.type === 'sound') k.dataset.sound = b.sound;
      dress(k, b);
      k.onclick = () => { if (!editing) press(b, k); };
      return k;
    }));
    if (editing) {
      const add = el('button', 'key add', el('span', 'glyph', svg('add')), el('span', 'name', 'Přidat'));
      add.onclick = () => { page = pi; editButton(-1); };
      grid.append(add);
    } else if (!p.buttons.length) grid.append(el('p', 'empty', 'Stránka je prázdná. Tlačítka přidáš přes Upravit.'));
    return grid;
  }));
  layoutKeys();
  showPage(page, false);
  paintKeys();
}

// Picks the number of columns that makes the tiles closest to a comfortable, slightly wide square.
function layoutKeys() {
  const w = $('pager').clientWidth, h = $('pager').clientHeight, gap = 14;
  if (!w) return;
  for (const grid of $('pager').children) {
    const n = Math.max(1, grid.children.length);
    let best = 3, score = Infinity, tall = 150;
    const fixed = Number(grid.dataset.cols);
    for (let cols = fixed || 2; cols <= (fixed || 8); cols++) {
      const tw = (w - 8 - gap * (cols - 1)) / cols, rows = Math.ceil(n / cols);
      if (tw < 104 && !fixed) break;
      const th = Math.min(tw / .95, Math.max(118, (h - 12 - gap * (rows - 1)) / rows));
      const over = Math.max(0, rows * (th + gap) - gap - h + 12) / h, empty = Math.max(0, h - rows * (th + gap)) / h;
      const s = Math.abs(Math.log(tw / th / 1.12)) + over * 1.4 + empty * .8 + (tw > 230 ? .5 : 0);
      if (s < score) { score = s; best = cols; tall = th; }
    }
    grid.style.setProperty('--cols', best);
    grid.style.setProperty('--tall', Math.floor(tall) + 'px');
  }
}
new ResizeObserver(() => { layoutKeys(); if (config && where === 'home') showPage(page, false); }).observe($('pager'));

async function act(action) {
  if (RISKY[action] && !(await sure(...RISKY[action]))) return;
  try { await api('POST', '/api/action', { action }); poll(); } catch (e) { fail(e); }
}
async function press(b, k) {
  if (b.type === 'action' && RISKY[b.action] && !(await sure(...RISKY[b.action]))) return;
  if (b.type === 'series' && b.steps.some((s) => RISKY[findButton(s.button)?.action]) && !(await sure(`Spustit ${b.label}?`, 'Série PC uspí, restartuje nebo vypne.', 'Spustit'))) return;
  if (b.type === 'action' && (b.action === 'discordCamera' || b.action === 'discordShare') && dc.channel) return callKey(b.action);
  k.classList.add('busy');
  try { await api('POST', '/api/press', { id: b.id }); k.classList.add('done'); setTimeout(() => k.classList.remove('done'), 450); poll(); }
  catch (e) { fail(e); } finally { k.classList.remove('busy'); }
}
function paintKeys() {
  for (const k of document.querySelectorAll('.key[data-channel]')) k.classList.toggle('joined', dc.channel?.id === k.dataset.channel);
  for (const k of document.querySelectorAll('.key[data-act]')) {
    const a = k.dataset.act;
    k.classList.toggle('off', (a === 'mic' && live.mic === 'muted') || (a === 'mute' && !!live.muted) || (a === 'discordMute' && !!dc.mute) || (a === 'discordDeaf' && !!dc.deaf));
    k.classList.toggle('joined', (a === 'discordCamera' && !!dc.camera) || (a === 'discordShare' && !!dc.sharing));
  }
}

$('edit').onclick = () => { editing = !editing; render(); };
// A tap beside the tiles ends the editing. A tile dragged with a mouse ends in a click there too, so the start counts as well.
const onTiles = (e) => !!e.target.closest?.('.key, #tabs button, #edit');
let besideTiles = false;
addEventListener('pointerdown', (e) => { besideTiles = !onTiles(e); }, true);
$('deck').addEventListener('click', (e) => { if (editing && !studio && besideTiles && !onTiles(e)) { editing = false; render(); } });
async function save(next) {
  const before = config;
  config = await api('PUT', '/api/config', next);
  if (studio) tellEditor({ saved: before });
  render();
}
const copy = () => structuredClone(config);

// ---------- Rearranging by hand ----------
let carry = null;
// The tile whose place in the grid is at this point. A tile that is just moving aside is drawn elsewhere for a while,
// and going by what is drawn would swap the two back again.
function keyAt(grid, x, y) {
  const r = grid.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  x += grid.offsetLeft - r.left; y += grid.offsetTop - r.top + grid.scrollTop;
  return [...grid.querySelectorAll('.key:not(.add)')].find((n) => x >= n.offsetLeft && x < n.offsetLeft + n.offsetWidth && y >= n.offsetTop && y < n.offsetTop + n.offsetHeight);
}
$('pager').addEventListener('pointerdown', (e) => {
  const k = e.target.closest('.key:not(.add)');
  if (!editing || !k || carry || e.button) return;
  carry = { id: e.pointerId, k, x: e.clientX, y: e.clientY, ghost: null, over: null };
  k.setPointerCapture(e.pointerId);
});
$('pager').addEventListener('pointermove', (e) => {
  if (carry?.id !== e.pointerId) return;
  const { k } = carry;
  if (!carry.ghost) {
    if (Math.hypot(e.clientX - carry.x, e.clientY - carry.y) < 8) return;
    const r = k.getBoundingClientRect(), g = k.cloneNode(true);
    g.classList.add('ghost');
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
    carry.ghost = g; carry.dx = e.clientX - r.left; carry.dy = e.clientY - r.top;
    document.body.append(g);
    k.classList.add('lifted');
  }
  carry.ghost.style.transform = `translate(${e.clientX - carry.dx}px, ${e.clientY - carry.dy}px) scale(1.06)`;
  const under = document.elementsFromPoint(e.clientX, e.clientY);
  const tab = under.find((n) => n.parentNode === $('tabs') && n.dataset.page !== undefined);
  if (tab && Number(tab.dataset.page) !== page) {
    if (carry.over !== tab) {
      carry.over = tab;
      clearTimeout(carry.wait);
      carry.wait = setTimeout(() => {
        if (!carry) return;
        showPage(Number(tab.dataset.page));
        const grid = $('pager').children[page];
        grid.insertBefore(k, grid.querySelector('.add'));
        layoutKeys();
      }, 350);
    }
    return;
  }
  clearTimeout(carry.wait);
  carry.over = null;
  const target = keyAt(k.parentNode, e.clientX, e.clientY);
  if (!target || target === k) return;
  const all = [...k.parentNode.children], before = new Map(all.map((n) => [n, n.getBoundingClientRect()]));
  target[all.indexOf(k) < all.indexOf(target) ? 'after' : 'before'](k);
  for (const [n, a] of before) {
    const b = n.getBoundingClientRect();
    if (n !== k && (a.left !== b.left || a.top !== b.top)) n.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }
});
async function dropKey(e) {
  if (carry?.id !== e.pointerId) return;
  const { k, ghost, wait } = carry;
  carry = null;
  clearTimeout(wait);
  if (!ghost) {
    if (e.type !== 'pointerup') return;
    const pi = Number(k.parentNode.dataset.page);
    page = pi;
    return editButton(config.pages[pi].buttons.findIndex((b) => b.id === k.dataset.id));
  }
  ghost.remove();
  k.classList.remove('lifted');
  const next = copy();
  [...$('pager').children].forEach((g, i) => { next.pages[i].buttons = [...g.querySelectorAll('.key[data-id]')].map((n) => findButton(n.dataset.id)); });
  try { await save(next); } catch (err) { fail(err); render(); }
}
$('pager').addEventListener('pointerup', dropKey);
$('pager').addEventListener('pointercancel', dropKey);

// ---------- Button editor ----------
let current = -1, untouched = '';
function editButton(i) {
  if (studio) return tellEditor({ pick: 'button', page, id: config.pages[page].buttons[i]?.id || null });
  current = i;
  startForm(config.pages[page].buttons[i]);
  $('editTitle').textContent = i >= 0 ? 'Upravit tlačítko' : 'Nové tlačítko';
  $('editError').textContent = '';
  $('remove').hidden = i < 0;
  $('editor').showModal();
  showType();
  untouched = JSON.stringify(draft);
}
$('cancel').onclick = () => $('editor').close();
leave.editor = () => { if (JSON.stringify(draft) === untouched) $('editor').close(); else $('editForm').requestSubmit(); };
$('editForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  let b;
  try { b = readForm(); } catch (e) { $('editError').textContent = e.message; return; }
  const next = copy(), list = next.pages[page].buttons;
  if (current >= 0) list[current] = b; else list.push(b);
  try { await save(next); $('editor').close(); } catch (e) { $('editError').textContent = e.message; }
});
$('remove').onclick = async () => {
  const next = copy();
  next.pages[page].buttons.splice(current, 1);
  try { await save(next); $('editor').close(); } catch (e) { $('editError').textContent = e.message; }
};

// ---------- Page editor ----------
let currentPage = -1;
function editPage(i) {
  if (studio) return tellEditor({ pick: 'page', page: i });
  currentPage = i;
  $('pageTitle').textContent = i >= 0 ? 'Upravit stránku' : 'Nová stránka';
  $('pName').value = i >= 0 ? config.pages[i].name : '';
  $('pageRemove').hidden = i < 0 || config.pages.length < 2;
  $('pageError').textContent = '';
  $('pageEditor').showModal();
}
$('pageCancel').onclick = () => $('pageEditor').close();
leave.pageEditor = () => { if ($('pName').value.trim() === (config.pages[currentPage]?.name ?? '')) $('pageEditor').close(); else $('pageForm').requestSubmit(); };
async function changePage(fn) {
  const next = copy();
  const to = fn(next.pages);
  try { await save(next); showPage(to, false); $('pageEditor').close(); } catch (e) { $('pageError').textContent = e.message; }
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
$('pageRemove').onclick = async () => {
  if (!(await sure(`Smazat stránku ${config.pages[currentPage].name}?`, 'Zmizí i její tlačítka.', 'Smazat'))) return;
  changePage((p) => { p.splice(currentPage, 1); return 0; });
};

// ---------- Fixed controls ----------
for (const e of document.querySelectorAll('[data-icon]')) setIcon(e, e.dataset.icon);
for (const e of document.querySelectorAll('[data-action]')) e.addEventListener('click', () => act(e.dataset.action));

const sendVolume = pump((v) => api('POST', '/api/volume', { value: v }));
const volume = slider($('volume'), { onInput: (v) => { volNum.textContent = v; sendVolume(v); } });
const volNum = el('output', 'num');
$('volume').append(volNum);

let song = null;
const seek = slider($('seek'), { text: clockText, onInput: (v) => setText('posNow', clockText(v)), onDone: async (v) => {
  if (!song?.seek) return;
  song = { ...song, position: v, at: Date.now() };
  try { await api('POST', '/api/seek', { position: v }); } catch (e) { fail(e); }
} });
function paintProgress() {
  $('progress').hidden = !song?.length;
  if (!song?.length || seek.held) return;
  const at = Math.min(song.length, song.position + (song.playing ? (Date.now() - song.at) / 1000 : 0));
  seek.max(song.length);
  seek.set(at);
  setText('posNow', clockText(at));
  setText('posEnd', clockText(song.length));
}

// ---------- Live data ----------
const G = {};
for (const [id, name] of [['cpu', 'CPU'], ['gpu', 'GPU'], ['ram', 'RAM'], ['vram', 'VRAM']]) {
  const box = el('span', 'gauge');
  box.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="rail-ring" cx="32" cy="32" r="28"/><circle class="ring" cx="32" cy="32" r="28" pathLength="100"/></svg>';
  G[id] = { box, num: el('b'), note: el('small', '', name), name };
  box.append(G[id].num, G[id].note);
  $('gauges').append(box);
}
$('gauges').onclick = () => go('perf');
function gauge(id, percent, note, hot) {
  const g = G[id];
  g.box.hidden = percent == null || g.off;
  if (g.box.hidden) return;
  g.box.querySelector('.ring').style.strokeDashoffset = 100 - percent;
  g.num.textContent = percent;
  g.note.textContent = note || g.name;
  g.box.classList.toggle('hot', !!hot);
}

function paint(s) {
  live = s;
  const g = s.gpu;
  gauge('cpu', s.cpu, '', s.cpu >= 90);
  gauge('gpu', g?.percent, g && `GPU ${g.temp}°`, g?.temp >= 83);
  gauge('ram', s.ram?.percent, '', s.ram?.percent >= 90);
  gauge('vram', g ? Math.round(100 * g.used / g.total) : null, '', g && g.used / g.total >= .95);

  const m = s.media;
  song = m ? { ...m, at: Date.now() } : null;
  setText('title', m?.title || 'Nic nehraje');
  setText('artist', m?.artist || (m ? '' : 'Pusť si něco na PC'));
  setText('miniTitle', m?.title || 'Nic nehraje');
  setText('miniArtist', m?.artist || '');
  for (const b of document.querySelectorAll('[data-play]')) setIcon(b, m?.playing ? 'pause' : 'play');
  const src = m?.art ? '/api/art?k=' + m.art : '';
  if ($('art').hidden !== !src) { $('art').hidden = !src; paintColors(); }
  $('miniArt').hidden = !src;
  if (src && $('art').getAttribute('src') !== src) for (const id of ['art', 'miniArt']) $(id).src = src;
  paintProgress();

  if (s.volume != null && !volume.held && sendVolume.quiet()) { volume.set(s.volume); volNum.textContent = s.volume; }
  $('volume').setAttribute('aria-disabled', s.volume == null);
  $('mute').classList.toggle('off', s.muted);
  $('volume').classList.toggle('off', s.muted);
  setIcon($('mute'), s.muted ? 'speakerOff' : 'speaker');
  $('mic').hidden = !s.mic;
  $('mic').classList.toggle('off', s.mic === 'muted');
  setIcon($('micIcon'), s.mic === 'muted' ? 'micOff' : 'mic');
  setText('micText', s.mic === 'muted' ? 'Ztlumený' : 'Mikrofon');
  paintBattery(s.tablet);
  paintPerf(s);
  paintKeys();
}
$('art').addEventListener('load', () => { coverColors = pictureColors($('art')); paintColors(); });

let ownBattery = null, warned = false;
// Works only where the browser trusts the page (on the PC itself); the tablet's own system reports its battery to the PC instead.
navigator.getBattery?.().then((b) => {
  const read = () => { ownBattery = b.charging && b.level === 1 && b.dischargingTime === Infinity ? null : { battery: Math.round(b.level * 100), charging: b.charging }; };
  read();
  for (const t of ['levelchange', 'chargingchange']) b.addEventListener(t, read);
}).catch(() => {});
function paintBattery(tablet) {
  const b = tablet || ownBattery;
  $('battery').hidden = !b;
  if (!b) return;
  const low = b.battery <= 15 && !b.charging;
  $('battery').classList.toggle('low', low);
  $('battery').classList.toggle('charging', b.charging);
  $('battery').style.setProperty('--at', b.battery / 100);
  setText('batteryNum', b.battery + ' %');
  $('battery').setAttribute('aria-label', `Baterie tabletu ${b.battery} %${b.charging ? ', nabíjí se' : ''}`);
  if (low && !warned) toast(`Tablet má už jen ${b.battery} % baterie.`);
  warned = low;
}

// Changes made on another device show up here without a reload, and so does a new version of the panel.
const seen = {};
async function sync(s) {
  if (seen.build && s.build && seen.build !== s.build && (!editing || studio) && !document.querySelector('dialog[open]')) { location.reload(); return; }
  seen.build ??= s.build;
  if (seen.srev !== s.srev) {
    if (seen.srev) { settings = await api('GET', '/api/settings'); settingsChanged(); }
    seen.srev = s.srev;
  }
  if (seen.rev !== s.rev && (!editing || studio) && !carry) {
    if (seen.rev) { config = await api('GET', '/api/config'); render(); }
    seen.rev = s.rev;
  }
}

let misses = 0, polling = false;
async function poll() {
  if ($('deck').hidden || document.hidden || polling) return;
  polling = true;
  try {
    const s = await api('GET', '/api/state');
    paint(s);
    await sync(s);
    if (stream?.readyState === EventSource.CLOSED) listen();
    misses = 0;
    $('offline').hidden = true;
  } catch (e) { if (e.message !== 'pair' && ++misses >= 2) $('offline').hidden = false; }
  finally { polling = false; }
}

// ---------- Weather ----------
const SKIES = [[0, 'jasno', 'sun', 'moon'], [1, 'skoro jasno', 'sunCloud', 'moonCloud'], [2, 'polojasno', 'sunCloud', 'moonCloud'], [3, 'zataženo', 'cloud'], [48, 'mlha', 'fog'],
  [57, 'mrholení', 'rain'], [67, 'déšť', 'rain'], [77, 'sněžení', 'snow'], [82, 'přeháňky', 'rain'], [86, 'sněhové přeháňky', 'snow'], [99, 'bouřka', 'storm']];
const sky = (code, day = true) => { const s = SKIES.find((x) => code <= x[0]) || SKIES[3]; return { text: s[1], icon: day ? s[2] : s[3] || s[2] }; };
let forecast = null;
async function loadWeather() {
  try { forecast = settings?.city ? await api('GET', '/api/weather') : null; } catch { /* keep the last one */ }
  $('weather').hidden = !forecast;
  paintHours();
  if (!forecast) return;
  const s = sky(forecast.code, forecast.day);
  setIcon($('wIcon'), s.icon);
  setText('wTemp', forecast.temp + '°');
  setText('wText', s.text);
}
// The next few hours as a card on the home screen.
function paintHours() {
  $('nextHours').hidden = !forecast;
  if (forecast) $('nextHours').replaceChildren(...forecast.hours.filter((_, i) => i % 3 === 0).slice(0, 5).map((h, i) => el('span', '', el('small', '', i ? h.time : 'teď'), svg(sky(h.code, h.day).icon), el('b', '', h.temp + '°'))));
}
$('weather').onclick = $('nextHours').onclick = () => {
  const f = forecast, s = sky(f.code, f.day);
  $('fcCity').textContent = f.city;
  $('fcNow').textContent = `Teď ${f.temp} °C a ${s.text}, pocitově ${f.feels} °C, vítr ${f.wind} km/h. Slunce ${f.sunrise} až ${f.sunset}.`;
  $('fcHours').replaceChildren(...f.hours.filter((_, i) => i % 2 === 0).map((h) => el('div', '', el('span', 'soft', h.time), svg(sky(h.code, h.day).icon), el('b', '', h.temp + '°'), el('small', '', h.rain >= 10 ? h.rain + ' %' : ''))));
  const lo = Math.min(...f.days.map((d) => d.min)), hi = Math.max(...f.days.map((d) => d.max)), span = hi - lo || 1;
  $('fcDays').replaceChildren(...f.days.map((d, i) => {
    const range = el('i');
    range.style.left = (100 * (d.min - lo)) / span + '%';
    range.style.right = (100 * (hi - d.max)) / span + '%';
    const name = i ? new Date(d.date + 'T12:00').toLocaleDateString('cs-CZ', { weekday: 'long' }) : 'dnes';
    return el('div', '', el('span', '', name), svg(sky(d.code).icon), el('span', 'soft', d.min + '°'), el('div', 'range', range), el('b', '', d.max + '°'));
  }));
  $('forecast').showModal();
};

// ---------- Settings ----------
function settingsChanged() {
  paintSettings();
  paintColors();
  paintNotices();
  loadWeather();
}
hooks.settings = settingsChanged;
$('openSettings').onclick = () => {
  const t = live.tablet;
  $('sTablet').hidden = !t;
  if (t) $('sTablet').textContent = `Tablet: baterie ${t.battery} %${t.charging ? ' a je v síti' : ''}.` + (t.current === null ? '' : t.current ? ' Systém tabletu je aktuální.' : ' Pro tablet je nová verze, stáhne si ji z GitHubu po zapnutí.');
  $('sCities').hidden = true;
  $('sCity').value = '';
  $('settings').showModal();
  listNoticeApps().catch(fail);
};
// Enter in a search field must not close the dialog.
for (const id of ['settings', 'editor']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'search') e.preventDefault(); });

// ---------- Quiet mode ----------
let touched = Date.now();
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { touched = Date.now(); }, true);
function rest() { $('ambient').hidden = false; tick(); }
function wake() { touched = Date.now(); if (!$('ambient').hidden) { $('ambient').hidden = true; if (where === 'mixer') mixLoop(); } }
$('rest').onclick = rest;
$('ambient').addEventListener('click', wake);
// Only touching the panel counts: the PC is mostly in use while the tablet just stands beside it.
function restIfIdle() {
  const limit = (settings?.ambient || 0) * 60000;
  if (!limit || Date.now() - touched < limit || studio || !$('ambient').hidden || $('deck').hidden || !$('alarm').hidden) return;
  // Somebody may be watching the countdown, and a half-edited button would be lost.
  if ((where === 'timer' && running()) || $('editor').open) return;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  rest();
}

function tick() {
  const d = new Date();
  const time = d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }), date = d.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
  for (const id of ['time', 'railTime']) setText(id, time);
  setText('aTime', d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit', second: '2-digit' }));
  setText('date', date);
  // Drifts slowly so the same pixels are not lit for hours.
  const m = d.getHours() * 60 + d.getMinutes();
  $('aTime').style.transform = `translate(${Math.sin(m / 7) * 3}vw, ${Math.cos(m / 11) * 4}vh)`;
  if (d.getMinutes() === 0 && d.getSeconds() === 0) paintColors();
  paintProgress();
  restIfIdle();
}

async function open() {
  [config, settings] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/settings')]);
  $('pair').hidden = true;
  $('deck').hidden = false;
  settingsChanged();
  if (studio) editing = true;
  go(where);
  render();
  if (studio) tellEditor({ ready: true });
  listen();
  await poll();
}

if (studio) {
  document.body.classList.add('studio');
  // Only the tiles, their tabs and the pairing form react here; a card tells the editor which one it is.
  for (const t of ['pointerdown', 'pointerup', 'click', 'keydown', 'focusin']) {
    addEventListener(t, (e) => {
      const at = e.target;
      if (at.closest?.('#pair, #banners') || (at.closest?.('#pager, #tabs') && (t !== 'click' || !besideTiles || onTiles(e)))) return;
      e.stopImmediatePropagation();
      if (t === 'focusin') return at.blur?.();
      if (t !== 'keydown') e.preventDefault();
      if (t !== 'click') return;
      const card = at.closest?.('[data-widget]'), nav = at.closest?.('[data-go]');
      if (card) tellEditor({ pick: 'widget', id: card.dataset.widget }); else if (nav) tellEditor({ pick: 'rail', id: nav.dataset.go }); else if (at.closest?.('#openSettings')) tellEditor({ pick: 'settings' }); else tellEditor({ pick: 'nothing' });
    }, true);
  }
  let chosen = null;
  const mark = () => { for (const k of document.querySelectorAll('#pager .key')) k.classList.toggle('chosen', !!chosen && k.dataset.id === chosen); };
  new MutationObserver(mark).observe($('pager'), { childList: true });
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent) return;
    if ('chosen' in e.data) { chosen = e.data.chosen; mark(); }
    if (Number.isInteger(e.data.page) && config) showPage(e.data.page, false);
    if (e.data.refresh) refreshNow();
  });
}
// A poll may be under way with the old state, so ask again until this change has arrived.
async function refreshNow() { while (polling) await new Promise((done) => setTimeout(done, 30)); await poll(); }

initDiscord();
initRemote();
initTimer();
paintColors();
tick();
// Right after each full second, so the seconds of the quiet mode never skip.
(function beat() { setTimeout(() => { tick(); beat(); }, 1005 - (Date.now() % 1000)); })();
setInterval(poll, 1000);
setInterval(loadWeather, 10 * 60000);
document.addEventListener('visibilitychange', () => { poll(); if (where === 'mixer') mixLoop(); });
addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
(async function start() {
  try { await open(); } catch (e) {
    if (e.message === 'pair') return;
    $('offline').hidden = false;
    setTimeout(start, 2000);
  }
})();
