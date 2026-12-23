'use strict';
const ACTION_NAMES = {
  playpause: 'Přehrát / pozastavit', next: 'Další skladba', prev: 'Předchozí skladba', mute: 'Ztlumit zvuk', volup: 'Hlasitěji', voldown: 'Tišeji',
  mic: 'Ztlumit mikrofon', discordMute: 'Discord: ztlumit se', discordDeaf: 'Discord: vypnout zvuk', discordLeave: 'Discord: odejít z hovoru',
  snip: 'Výstřižek obrazovky', screenshot: 'Uložit snímek obrazovky', record: 'Nahrávat hru', desktop: 'Zobrazit plochu', taskview: 'Přehled oken',
  taskmgr: 'Správce úloh', lock: 'Zamknout PC', screenoff: 'Zhasnout monitory', sleep: 'Uspat PC', restart: 'Restartovat PC', shutdown: 'Vypnout PC',
};
const ACTION_ICONS = { playpause: 'play', mute: 'speakerOff', discordMute: 'micOff', discordDeaf: 'phonesOff', discordLeave: 'leave' };
const RISKY = {
  sleep: ['Uspat PC?', 'Panel pak ukáže jen hodiny, dokud PC zase neprobudíš.', 'Uspat'],
  restart: ['Restartovat PC?', 'Ulož si rozdělanou práci.', 'Restartovat'],
  shutdown: ['Vypnout PC?', 'Ulož si rozdělanou práci.', 'Vypnout'],
};
const KINDS = { app: 'Aplikace', url: 'Web', action: 'Funkce', keys: 'Zkratka', text: 'Text', series: 'Série', voice: 'Hovor' };
const COLORS = ['', '#ff7d5c', '#f2b13c', '#8fd06a', '#3fc1a5', '#4aa8f0', '#8f8cf5', '#e07bd0', '#f0566f', '#8a939c'];
const EMOJIS = ['🎮', '🎧', '🎵', '🎬', '📺', '💬', '📁', '📝', '📚', '🧮', '💻', '🌐', '🔥', '⭐', '❤️', '🚀', '⚡', '🏠', '🌙', '☕', '🎯', '🏆', '🔒', '🧹'];

let config = null, settings = null, live = {}, editing = false;
let where = 'home', page = 0;

// ---------- Colours of the panel ----------
const THEMES = {
  music: ['Podle hudby', null], sky: ['Podle denní doby', null],
  coral: ['Korál', ['#ff7d5c', '#d6496f', '#6a3f8f']], honey: ['Med', ['#f2b13c', '#c96a2b', '#6b3f5c']],
  sage: ['Šalvěj', ['#7fc08a', '#3f8f86', '#3b5a7a']], lagoon: ['Laguna', ['#3fc1c9', '#2f7fbf', '#354a9c']],
  iris: ['Kosatec', ['#8f8cf5', '#b36fd6', '#3f5fb5']], rose: ['Růže', ['#f58fb0', '#b85a9e', '#4f4a9a']],
  graphite: ['Grafit', ['#9aa3ad', '#6f7883', '#4c545e']],
};
let coverColors = [];
function skyColors(h = new Date().getHours()) {
  if (h < 5 || h >= 21) return ['#6f86e8', '#31508f', '#3a2f6b'];
  if (h < 8) return ['#ff9f7a', '#c96a9a', '#4f6fc0'];
  if (h < 16) return ['#5fb4f2', '#3f86d0', '#3fa7a0'];
  return ['#ff8a5c', '#b84f7f', '#4a3f95'];
}
function paintColors() {
  const theme = settings?.theme || 'music';
  let c = THEMES[theme][1] || (theme === 'music' && $('art').hidden === false && coverColors.length ? coverColors : skyColors());
  // One or two colours in a cover are common; the missing ones are its neighbours.
  c = [c[0], c[1] || `color-mix(in oklch, ${c[0]} 70%, #4a4a8c)`, c[2] || `color-mix(in oklch, ${c[0]} 55%, #20304a)`];
  c.forEach((v, i) => document.documentElement.style.setProperty('--c' + (i + 1), v));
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
const NAV = { home: ['Domů', 'home'], mixer: ['Zvuk', 'sliders'], perf: ['Výkon', 'pulse'], discord: ['Discord', 'discord'], remote: ['Ovládání', 'pointer'], timer: ['Časovač', 'timer'] };
$('nav').replaceChildren(...Object.entries(NAV).map(([id, [name, icon]]) => {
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

// ---------- Keys ----------
const findButton = (id) => config.pages.flatMap((p) => p.buttons).find((b) => b.id === id);

function face(b) {
  if (b.emoji) return el('span', 'glyph emoji', b.emoji);
  if (b.type === 'keys') return el('span', 'glyph combo', b.keys);
  const name = b.type === 'action' ? ACTION_ICONS[b.action] || b.action : { voice: 'voice', text: 'text', series: 'series' }[b.type] || 'web';
  return el('span', 'glyph', svg(name));
}
// Fills a tile with the button's looks; the colour comes from its icon unless the user picked one.
function dress(k, b) {
  const name = el('span', 'name', b.label);
  k.style.removeProperty('--tint');
  if (b.color) k.style.setProperty('--tint', b.color);
  if (b.type === 'app' && b.appId && !b.emoji) {
    const img = new Image();
    img.alt = '';
    img.draggable = false;
    img.onload = () => { const c = pictureColors(img)[0]; if (c && !b.color) k.style.setProperty('--tint', c); };
    img.onerror = () => img.replaceWith(face({ type: 'url' }));
    img.src = '/api/icon?app=' + encodeURIComponent(b.appId);
    k.replaceChildren(img, name);
  } else k.replaceChildren(face(b), name);
}

function renderTabs() {
  const list = config.pages.map((p, i) => {
    const t = el('button', '', p.name);
    t.dataset.page = i;
    if (i === page) t.setAttribute('aria-current', 'page');
    t.onclick = () => { if (i === page && editing) return editPage(i); showPage(i); };
    return t;
  });
  if (editing && config.pages.length < 12) {
    const t = el('button', '', '+ Stránka');
    t.onclick = () => editPage(-1);
    list.push(t);
  }
  $('tabs').replaceChildren(...list);
  $('editText').textContent = editing ? 'Hotovo' : 'Upravit';
  $('edit').classList.toggle('on', editing);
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
  renderTabs();
  $('pager').classList.toggle('editing', editing);
  $('pager').replaceChildren(...config.pages.map((p, pi) => {
    const grid = el('div', 'keys');
    grid.dataset.page = pi;
    grid.append(...p.buttons.map((b) => {
      const k = el('button', 'key');
      k.dataset.id = b.id;
      if (b.type === 'action') k.dataset.act = b.action;
      if (b.type === 'voice') k.dataset.channel = b.channel;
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
    for (let cols = 2; cols <= 8; cols++) {
      const tw = (w - 8 - gap * (cols - 1)) / cols, rows = Math.ceil(n / cols);
      if (tw < 104) break;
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
  k.classList.add('busy');
  try { await api('POST', '/api/press', { id: b.id }); k.classList.add('done'); setTimeout(() => k.classList.remove('done'), 450); poll(); }
  catch (e) { fail(e); } finally { k.classList.remove('busy'); }
}
function paintKeys() {
  for (const k of document.querySelectorAll('.key[data-channel]')) k.classList.toggle('joined', dc.channel?.id === k.dataset.channel);
  for (const k of document.querySelectorAll('.key[data-act]')) {
    const a = k.dataset.act;
    k.classList.toggle('off', (a === 'mic' && live.mic === 'muted') || (a === 'mute' && !!live.muted) || (a === 'discordMute' && !!dc.mute) || (a === 'discordDeaf' && !!dc.deaf));
  }
}

$('edit').onclick = () => { editing = !editing; render(); };
async function save(next) { config = await api('PUT', '/api/config', next); render(); }
const copy = () => structuredClone(config);

// ---------- Rearranging by hand ----------
let carry = null;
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
  const target = under.find((n) => n.classList?.contains('key') && n !== k && n !== carry.ghost && !n.classList.contains('add') && n.parentNode.classList.contains('keys'));
  if (!target || target.parentNode !== k.parentNode) return;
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
let apps = null, current = -1, draft = null;
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

$('fTypes').append(...Object.entries(KINDS).map(([v, n]) => {
  const i = el('input'); i.type = 'radio'; i.name = 'type'; i.value = v;
  return el('label', '', i, el('span', '', n));
}));
$('fColors').append(...COLORS.map((c) => {
  const b = el('button', c ? '' : 'auto', c ? '' : 'Auto');
  b.dataset.color = c;
  if (c) { b.style.setProperty('--swatch', c); b.setAttribute('aria-label', 'Barva ' + c); }
  b.onclick = () => { draft.color = c; paintDraft(); };
  return b;
}));
$('fEmojis').append(...['', ...EMOJIS].map((m) => {
  const b = el('button', m ? '' : 'auto', m || 'Bez');
  b.dataset.emoji = m;
  b.onclick = () => { draft.emoji = m; paintDraft(); };
  return b;
}));
$('fKeyChips').append(...['Ctrl', 'Shift', 'Alt', 'Win', 'Enter', 'Esc', 'Tab', 'F5', 'F11'].map((k) => {
  const b = el('button', 'chip', k);
  b.onclick = () => { const f = $('fKeys'); f.value = f.value.trim() ? f.value.replace(/\+?\s*$/, '+') + k : k; draft.keys = f.value; paintDraft(); };
  return b;
}));
$('fActions').append(...Object.entries(ACTION_NAMES).map(([a, name]) => {
  const b = el('button', '', svg(ACTION_ICONS[a] || a), el('span', '', name));
  b.dataset.action = a;
  b.setAttribute('role', 'option');
  b.onclick = () => { autoName(ACTION_NAMES[draft.action], name); draft.action = a; paintDraft(); };
  return b;
}));
// Fills the name in unless the user has written their own.
function autoName(old, name) {
  const f = $('fLabel');
  if (!f.value.trim() || f.value === (old || '').slice(0, 30)) f.value = draft.label = name.slice(0, 30);
}
function paintDraft() {
  dress($('preview'), { ...draft, label: draft.label || 'Název' });
  $('preview').classList.toggle('call', draft.type === 'voice');
  for (const b of $('fColors').children) b.setAttribute('aria-pressed', b.dataset.color === (draft.color || ''));
  for (const b of $('fEmojis').children) b.setAttribute('aria-pressed', b.dataset.emoji === (draft.emoji || ''));
  for (const b of $('fActions').children) b.setAttribute('aria-selected', b.dataset.action === draft.action);
  $('fSteps').replaceChildren(...draft.steps.map((s, i) => {
    const b = el('button', 'chip', s.wait ? `počkat ${s.wait} s` : findButton(s.button)?.label || 'smazané tlačítko', el('span', 'x', '×'));
    b.setAttribute('aria-label', 'Odebrat krok ' + b.firstChild.textContent);
    b.onclick = () => { draft.steps.splice(i, 1); paintDraft(); };
    return el('li', '', b);
  }));
}
function showType() {
  draft.type = document.querySelector('[name=type]:checked').value;
  for (const e of document.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== draft.type;
  if (draft.type === 'app') listApps();
  if (draft.type === 'voice') showVoiceFields(draft);
  if (draft.type === 'series') {
    const all = config.pages.flatMap((p) => p.buttons).filter((b) => b.type !== 'series' && b.id !== draft.id);
    const add = (step) => () => { if (draft.steps.length < 12) { draft.steps.push(step); paintDraft(); } };
    const pause = el('button', '', svg('timer'), el('span', '', 'Počkat 2 s'));
    pause.onclick = add({ wait: 2 });
    $('fSources').replaceChildren(pause, ...all.map((b) => { const e = el('button', '', svg('add'), el('span', '', b.label)); e.onclick = add({ button: b.id }); return e; }));
  }
  paintDraft();
}
$('fTypes').addEventListener('change', showType);
$('fLabel').addEventListener('input', () => { draft.label = $('fLabel').value; $('preview').querySelector('.name').textContent = draft.label || 'Název'; });
$('fKeys').addEventListener('input', () => { draft.keys = $('fKeys').value; paintDraft(); });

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
      paintDraft();
    };
    return o;
  }));
  if (!hits.length) $('appList').textContent = 'Nic takového na PC není.';
  $('appList').querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'center' });
}
$('fSearch').addEventListener('input', listApps);

function editButton(i) {
  current = i;
  draft = { type: 'app', label: '', appId: '', url: '', keys: '', action: 'playpause', text: '', steps: [], color: '', emoji: '', ...(i >= 0 ? structuredClone(config.pages[page].buttons[i]) : {}) };
  $('editTitle').textContent = i >= 0 ? 'Upravit tlačítko' : 'Nové tlačítko';
  $('fLabel').value = draft.label;
  $('fUrl').value = draft.url;
  $('fKeys').value = draft.keys;
  $('fText').value = draft.text;
  $('fSearch').value = '';
  $('editError').textContent = '';
  $('remove').hidden = i < 0;
  document.querySelector(`[name=type][value=${draft.type}]`).checked = true;
  $('editor').showModal();
  showType();
}
$('cancel').onclick = () => $('editor').close();
$('editForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const { type, id, color, emoji } = draft;
  const b = { label: $('fLabel').value, type, color, emoji, ...(id ? { id } : {}) };
  if (type === 'app') {
    if (!draft.appId) { $('editError').textContent = 'Vyber aplikaci ze seznamu.'; return; }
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
  if (type === 'action') { b.action = draft.action; b.label ||= ACTION_NAMES[b.action].slice(0, 30); }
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
  g.box.hidden = percent == null;
  if (percent == null) return;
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
  setText('aSong', m?.playing ? [m.title, m.artist].filter(Boolean).join(', ') : '');
  for (const b of document.querySelectorAll('[data-play]')) setIcon(b, m?.playing ? 'pause' : 'play');
  const src = m?.art ? '/api/art?k=' + m.art : '';
  if ($('art').hidden !== !src) { $('art').hidden = !src; paintColors(); }
  for (const id of ['miniArt', 'aArt']) $(id).hidden = !src || (id === 'aArt' && !m.playing);
  if (src && $('art').getAttribute('src') !== src) for (const id of ['art', 'miniArt', 'aArt']) $(id).src = src;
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
  if (seen.build && s.build && seen.build !== s.build && !editing && !document.querySelector('dialog[open]')) { location.reload(); return; }
  seen.build ??= s.build;
  if (seen.srev !== s.srev) {
    if (seen.srev) { settings = await api('GET', '/api/settings'); settingsChanged(); }
    seen.srev = s.srev;
  }
  if (seen.rev !== s.rev && !editing) {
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
  if (!forecast) return;
  const s = sky(forecast.code, forecast.day);
  setIcon($('wIcon'), s.icon);
  setText('wTemp', forecast.temp + '°');
  setText('wText', s.text);
}
$('weather').onclick = () => {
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
async function change(patch) {
  try { settings = await api('PUT', '/api/settings', { ...settings, ...patch }); settingsChanged(); } catch (e) { fail(e); }
}
function choices(box, list, key) {
  box.replaceChildren(...list.map(([v, name]) => { const b = el('button', '', name); b.value = v; b.onclick = () => change({ [key]: v }); return b; }));
}
choices($('sAmbient'), [[0, 'Nikdy'], [3, '3 min'], [5, '5 min'], [10, '10 min'], [20, '20 min'], [30, '30 min']], 'ambient');
choices($('sKeyboard'), [['auto', 'Automaticky'], ['on', 'Vždy'], ['off', 'Nikdy']], 'keyboard');
$('sThemes').append(...Object.entries(THEMES).map(([id, [name, colors]]) => {
  const b = el('button', '', el('i'), el('span', '', name));
  b.value = id;
  (colors || (id === 'sky' ? skyColors() : ['#f2b13c', '#e07bd0', '#4aa8f0'])).forEach((c, i) => b.style.setProperty('--c' + (i + 1), c));
  b.onclick = () => change({ theme: id });
  return b;
}));
function settingsChanged() {
  for (const [box, v] of [['sAmbient', settings.ambient], ['sKeyboard', settings.keyboard], ['sThemes', settings.theme]]) {
    for (const b of $(box).children) b.setAttribute('aria-pressed', b.value === String(v));
  }
  $('sCityNow').hidden = !settings.city;
  $('sCityName').textContent = settings.city?.name || '';
  paintColors();
  loadWeather();
}
$('openSettings').onclick = () => {
  const t = live.tablet;
  $('sTablet').hidden = !t;
  if (t) $('sTablet').textContent = `Tablet: baterie ${t.battery} %${t.charging ? ' a je v síti' : ''}.` + (t.current === null ? '' : t.current ? ' Systém tabletu je aktuální.' : ' Pro tablet je nová verze, stáhne si ji z GitHubu po zapnutí.');
  $('sCities').hidden = true;
  $('sCity').value = '';
  $('settings').showModal();
};
$('settingsClose').onclick = () => $('settings').close();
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
// Enter in a search field must not close the dialog.
for (const id of ['settings', 'editor']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'search') e.preventDefault(); });

// ---------- Quiet mode ----------
let touched = Date.now();
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { touched = Date.now(); }, true);
function rest() { $('ambient').hidden = false; tick(); }
function wake() { touched = Date.now(); if (!$('ambient').hidden) { $('ambient').hidden = true; if (where === 'mixer') mixLoop(); } }
$('rest').onclick = rest;
$('ambient').addEventListener('click', wake);
function restIfIdle() {
  const limit = (settings?.ambient || 0) * 60;
  if (!limit || !$('ambient').hidden || $('deck').hidden || editing || running() || dc.channel || document.querySelector('dialog[open]')) return;
  if (Date.now() - touched > limit * 1000 && (live.idle ?? 0) > limit) rest();
}

function tick() {
  const d = new Date();
  const time = d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }), date = d.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
  for (const id of ['time', 'railTime', 'aTime']) setText(id, time);
  setText('date', date);
  setText('aDate', date + (forecast ? `, ${forecast.temp}° a ${sky(forecast.code, forecast.day).text}` : ''));
  // Drifts slowly so the same pixels are not lit for hours.
  const m = d.getHours() * 60 + d.getMinutes();
  $('ambientBox').style.transform = `translate(${Math.sin(m / 7) * 3}vw, ${Math.cos(m / 11) * 4}vh)`;
  if (d.getMinutes() === 0 && d.getSeconds() === 0) paintColors();
  paintProgress();
  restIfIdle();
}

async function open() {
  [config, settings] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/settings')]);
  $('pair').hidden = true;
  $('deck').hidden = false;
  settingsChanged();
  go(where);
  render();
  listen();
  await poll();
}

initDiscord();
initRemote();
initTimer();
paintColors();
tick();
setInterval(tick, 1000);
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
