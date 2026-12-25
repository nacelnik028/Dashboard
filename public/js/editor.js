// Editor on the PC. The panel itself runs in the frame as a live preview; every change is saved at once and the tablet follows.
import { $, el, setIcon, setText, svg } from './dom.js';
import { S, emit, on } from './state.js';
import { api, fail, sure, toast } from './ui.js';
import { changeConfig, changeSettings, findButton, findPage, loadConfig, newId, placeOf, putButton, takeConfig } from './changes.js';
import { skyColors, useColors } from './colors.js';
import { PAGES } from './tile.js';
import { readForm, showType, startForm } from './keyform.js';
import { listDevices, listNoticeApps, showOnly } from './setform.js';
import { sortlist } from './sortlist.js';
import { paintPageApps, startPageApps } from './pageapps.js';

const SECTIONS = { home: ['Domů', 'home'], keys: ['Tlačítka', 'tiles'], settings: ['Nastavení', 'gear'] };
const WIDGET_NAMES = {
  clock: ['Hodiny a datum', 'timer', 'i s počasím'], voice: ['Hovor na Discordu', 'discord', 'objeví se, když v něm jsi'], player: ['Hudba', 'note', 'co hraje a ovládání'],
  gauges: ['Výkon PC', 'pulse', 'procesor, grafika, paměť'], forecast: ['Předpověď počasí', 'sunCloud', 'na dalších pár hodin'],
  notices: ['Oznámení z PC', 'bell', 'poslední zprávy'], note: ['Poznámka', 'pencil', 'vlastní text'],
};
const GAUGE_NAMES = { cpu: 'Procesor', gpu: 'Grafika', ram: 'Paměť', vram: 'Paměť grafiky' };
const frame = $('frame');
const tellPanel = (msg) => frame.contentWindow.postMessage(msg, location.origin);
let section = 'home', editing = null; // editing: id of the button in the form
const pageId = () => S.config.pages[S.page].id;

for (const e of document.querySelectorAll('[data-icon]')) setIcon(e, e.dataset.icon);

// ---------- Saving ----------
// A step back knows which version it left behind. When something else has changed since, on the tablet for example, it asks first.
const undos = [];
function remember(step, tag = '') {
  const last = undos.at(-1);
  // Typing one text is one step back, not one for every letter.
  if (tag && last?.tag === tag && Date.now() - last.at < 4000) { last.at = Date.now(); last.after = step.after; return; }
  undos.push({ ...step, tag, at: Date.now() });
  if (undos.length > 60) undos.shift();
  $('undo').disabled = false;
}
let queue = Promise.resolve();
function commit(edit, tag) {
  queue = queue.then(async () => {
    const before = await changeConfig(edit);
    if (!before) return;
    remember({ config: before, after: S.rev }, tag);
    $('editError').textContent = '';
    tellPanel({ refresh: true, page: S.page, chosen: editing });
  }).catch((err) => { if (section === 'keys' && editing) $('editError').textContent = err.message; else fail(err); });
  return queue;
}
async function stepBack() {
  const step = undos.at(-1);
  if (!step) return;
  if (step.config) {
    await loadConfig();
    if (S.rev !== step.after && !(await sure('Vrátit i novější změny?', 'Od té doby se panel změnil i jinde, třeba na tabletu. Vrácením se ztratí i tyhle změny.', 'Vrátit vše'))) return;
    await changeConfig((c) => { Object.assign(c, structuredClone(step.config)); });
  }
  if (step.settings) await changeSettings(step.settings);
  undos.pop();
  $('undo').disabled = !undos.length;
  paintAll();
  if (editing) { if (findButton(editing)) openKey(editing); else closeKey(); }
  tellPanel({ refresh: true, page: S.page, chosen: editing });
}
$('undo').onclick = () => { clearTimeout(draftWait); draftWait = null; queue = queue.then(stepBack).catch(fail); };
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !e.target.matches('input, textarea')) { e.preventDefault(); $('undo').click(); }
});
on('settings', (before) => { if (!before) return; remember({ settings: before }); paintHome(); tellPanel({ refresh: true }); });

// ---------- Sections ----------
$('sections').replaceChildren(...Object.entries(SECTIONS).map(([id, [name, icon]]) => {
  const b = el('button', '', svg(icon), el('span', '', name));
  b.dataset.go = id;
  b.onclick = () => show(id);
  return b;
}));
function show(id) {
  if (id !== 'keys') closeKey();
  section = id;
  for (const b of $('sections').children) { if (b.dataset.go === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  for (const s of Object.keys(SECTIONS)) $('s-' + s).hidden = s !== id;
  document.querySelector('.inspector').scrollTop = 0;
  if (id === 'settings') for (const list of [listNoticeApps, showOnly, listDevices]) list().catch(fail);
}
function paintAll() { emit('settings'); paintHome(); paintKeysPage(); }

// ---------- Home screen ----------
function segment(box, list, press) {
  box.replaceChildren(...list.map(([v, name]) => { const b = el('button', '', name); b.dataset.v = v; b.onclick = () => press(v); return b; }));
}
const mark = (box, v) => { for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.v === String(v)); };
const homeSet = (patch, tag) => commit((c) => { Object.assign(c.home, patch); }, tag);
segment($('sides'), [['left', 'Vlevo'], ['right', 'Vpravo']], (v) => homeSet({ side: v }).then(paintHome));
function paintHome() {
  const h = S.config.home;
  // Moving a row with the keyboard must not rebuild the list under the finger.
  const saveList = (key) => (list, keep) => homeSet({ [key]: list }).then(() => { if (!keep) paintHome(); });
  const names = S.settings.city ? WIDGET_NAMES : { ...WIDGET_NAMES, forecast: ['Předpověď počasí', 'sunCloud', 'nejdřív vyber město v Nastavení'] };
  sortlist($('widgetList'), names, h.widgets, saveList('widgets'));
  sortlist($('railList'), Object.fromEntries(Object.entries(PAGES).filter(([id]) => id !== 'home')), h.rail, saveList('rail'));
  mark($('sides'), h.side);
  $('noteField').hidden = !h.widgets.includes('note');
  if (document.activeElement !== $('note')) $('note').value = h.note;
  $('gaugeField').hidden = !h.widgets.includes('gauges');
  $('gaugeChips').replaceChildren(...Object.entries(GAUGE_NAMES).map(([id, name]) => {
    const b = el('button', 'chip', name), on = h.gauges.includes(id);
    b.setAttribute('aria-pressed', on);
    b.onclick = () => homeSet({ gauges: Object.keys(GAUGE_NAMES).filter((g) => (g === id ? !on : h.gauges.includes(g))) }).then(paintHome);
    return b;
  }));
}
function later(fn, ms = 350) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
$('note').addEventListener('input', later(() => homeSet({ note: $('note').value }, 'note')));
function flash(box, id) {
  const li = [...box.children].find((x) => x.dataset.id === id);
  if (!li) return;
  li.scrollIntoView({ block: 'nearest' });
  li.classList.add('flash');
  setTimeout(() => li.classList.remove('flash'), 1200);
}

// ---------- Pages with buttons ----------
segment($('cols'), [['', 'Auto'], ...[3, 4, 5, 6, 7].map((n) => [n, String(n)])], (v) => changePage((p) => { if (v) p.cols = v; else delete p.cols; }));
$('pageGit').onclick = () => changePage((p) => { if (p.git) delete p.git; else p.git = true; });
// The page is found by its id: the tablet may have moved it meanwhile.
function changePage(edit, tag, at = pageId()) {
  return commit((c) => { const p = findPage(at, c); return p ? edit(p) : false; }, tag).then(paintKeysPage);
}
function paintKeysPage() {
  const { page } = S, { pages } = S.config, p = pages[page];
  $('pageTabs').replaceChildren(...pages.map((x, i) => {
    const b = el('button', 'chip', x.name);
    b.setAttribute('aria-pressed', i === page);
    b.onclick = () => openPage(i);
    return b;
  }));
  if (pages.length < 12) {
    const add = el('button', 'chip', '+ Stránka');
    add.onclick = async () => {
      closeKey();
      const id = newId();
      await commit((c) => { c.pages.push({ id, name: 'Nová stránka', buttons: [] }); });
      openPage(S.config.pages.findIndex((x) => x.id === id));
      $('pName').select();
    };
    $('pageTabs').append(add);
  }
  if (document.activeElement !== $('pName')) $('pName').value = p.name;
  mark($('cols'), p.cols || '');
  paintPageApps(p);
  $('pageGit').setAttribute('aria-checked', !!p.git);
  $('pageLeft').hidden = $('pageRight').hidden = $('pageRemove').hidden = pages.length < 2;
  $('pageLeft').disabled = page === 0;
  $('pageRight').disabled = page === pages.length - 1;
}
startPageApps((edit) => { const at = pageId(); return commit((c) => { const p = findPage(at, c); return p ? edit(p, c.pages) : false; }).then(paintKeysPage); });
function openPage(i) { closeKey(); S.page = Math.max(0, i); paintKeysPage(); tellPanel({ page: S.page, chosen: null }); }
const sendName = later((at, name) => { if (name.trim()) changePage((p) => { p.name = name; }, 'page' + at, at); });
$('pName').addEventListener('input', () => sendName(pageId(), $('pName').value));
function movePage(by) {
  const at = pageId();
  return commit((c) => {
    const i = c.pages.findIndex((p) => p.id === at), to = i + by;
    if (i < 0 || to < 0 || to >= c.pages.length) return false;
    c.pages.splice(to, 0, ...c.pages.splice(i, 1));
  }).then(paintKeysPage);
}
$('pageLeft').onclick = () => movePage(-1);
$('pageRight').onclick = () => movePage(1);
$('pageRemove').onclick = async () => {
  const p = S.config.pages[S.page];
  if (p.buttons.length && !(await sure(`Smazat stránku ${p.name}?`, 'Zmizí i její tlačítka. Vrátit to jde tlačítkem Vrátit změnu.', 'Smazat'))) return;
  await commit((c) => { const i = c.pages.findIndex((x) => x.id === p.id); if (i < 0 || c.pages.length < 2) return false; c.pages.splice(i, 1); });
  paintKeysPage();
};

// ---------- One button ----------
let draftWait = null, fresh = false;
function openKey(id, page = S.page) {
  flushDraft();
  show('keys');
  S.page = page;
  paintKeysPage();
  const b = id && findButton(id);
  fresh = !b;
  editing = b ? id : newId();
  startForm(b || { id: editing });
  $('pageBox').hidden = true;
  $('keyBox').hidden = false;
  $('editError').textContent = '';
  $('keyRemove').hidden = $('keyCopy').hidden = fresh;
  showType();
  tellPanel({ page: S.page, chosen: editing });
}
function closeKey() {
  if (!editing) return;
  flushDraft();
  editing = null;
  $('pageBox').hidden = false;
  $('keyBox').hidden = true;
  tellPanel({ chosen: null });
}
on('draft', () => { clearTimeout(draftWait); draftWait = setTimeout(saveDraft, 350); });
function flushDraft() { if (draftWait) saveDraft(); }
function saveDraft() {
  clearTimeout(draftWait);
  draftWait = null;
  if (!editing) return;
  let b;
  try { b = readForm(); if (!b.label.trim()) throw new Error('Tlačítko potřebuje název.'); }
  // A new button is not finished yet, so there is nothing to complain about.
  catch (e) { $('editError').textContent = fresh ? '' : e.message; return; }
  const id = editing, at = pageId(), added = fresh;
  commit((c) => {
    if (!added && !findButton(id, c)) return false; // deleted on the tablet in the meantime
    putButton(c, b, at);
  }, 'key' + id).then(() => { if (editing === id && findButton(id)) { fresh = false; $('keyRemove').hidden = $('keyCopy').hidden = false; } });
}
$('addKey').onclick = () => openKey(null);
// Everything is saved on the way, so a click anywhere beside the form just closes it.
addEventListener('pointerdown', (e) => { if (editing && !e.target.closest('.inspector, #undo, dialog')) closeKey(); });
$('keyRemove').onclick = () => {
  const id = editing;
  clearTimeout(draftWait);
  draftWait = null;
  closeKey();
  commit((c) => { for (const p of c.pages) p.buttons = p.buttons.filter((b) => b.id !== id); });
};
$('keyCopy').onclick = async () => {
  flushDraft();
  const from = editing, id = newId();
  await commit((c) => { const at = placeOf(c, from); if (!at) return false; at.list.splice(at.i + 1, 0, { ...at.list[at.i], id }); });
  if (findButton(id)) openKey(id);
};

// ---------- Backup ----------
$('backupSave').onclick = async () => {
  try {
    await queue; // what was changed a moment ago belongs in it too
    const all = await api('GET', '/api/backup'), a = el('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(all)], { type: 'application/json' }));
    a.download = `panel-zaloha-${new Date().toLocaleDateString('sv-SE')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  } catch (e) { fail(e); }
};
$('backupLoad').addEventListener('change', async () => {
  const file = $('backupLoad').files[0];
  $('backupLoad').value = '';
  if (!file) return;
  let all = null;
  try { all = JSON.parse(await file.text()); } catch { /* the message below says it */ }
  if (all?.kind !== 'panel-pro-tablet') return toast('Tohle není záloha panelu.');
  const from = new Date(all.saved), when = isNaN(from) ? '' : ` z ${from.toLocaleDateString('cs-CZ')}`;
  if (!(await sure(`Obnovit zálohu${when}?`, 'Nahradí všechna tlačítka, stránky i nastavení. Dokud editor nezavřeš, jde to vzít zpátky tlačítkem Vrátit změnu.', 'Obnovit'))) return;
  queue = queue.then(async () => {
    const [settings] = await Promise.all([api('GET', '/api/settings'), loadConfig()]), before = S.config;
    const now = await api('POST', '/api/restore', all, 120000);
    takeConfig(now);
    S.settings = now.settings;
    remember({ config: before, settings, after: S.rev });
    paintAll();
    tellPanel({ refresh: true, page: S.page, chosen: null });
    toast('Záloha je obnovená.');
  }).catch(fail);
});

// ---------- Preview ----------
function fit() {
  const w = $('bench').clientWidth - 24, h = $('bench').clientHeight - 24, s = Math.max(.2, Math.min(1.25, w / 1280, h / 853));
  $('tablet').style.width = 1280 * s + 'px';
  $('tablet').style.height = 853 * s + 'px';
  frame.style.transform = `scale(${s})`;
}
new ResizeObserver(fit).observe($('bench'));
addEventListener('message', async (e) => {
  if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
  const m = e.data;
  if (m.colors) useColors(m.colors);
  if (m.ready) await start();
  if (!S.config) return;
  if (m.saved) {
    remember({ config: m.saved, after: m.after });
    queue = queue.then(async () => { await loadConfig(); paintKeysPage(); }).catch(fail);
  }
  if (m.pick === 'button') openKey(m.id, m.page);
  if (m.pick === 'page') { show('keys'); openPage(m.page); }
  if (m.pick === 'widget') { show('home'); flash($('widgetList'), m.id); }
  if (m.pick === 'rail') { show('home'); flash($('railList'), m.id); }
  if (m.pick === 'settings') show('settings');
  if (m.pick === 'nothing') closeKey();
});

// ---------- Start and staying up to date ----------
on('pair', () => $('desk').classList.add('locked'));
let seen = null;
async function start() {
  const [settings] = await Promise.all([api('GET', '/api/settings'), loadConfig()]);
  S.settings = settings;
  $('desk').classList.remove('locked');
  paintAll();
  show(section);
  watch();
}
async function watch() {
  if ($('desk').classList.contains('locked')) return;
  try {
    const s = await api('GET', '/api/state', undefined, 8000);
    $('offline').hidden = true;
    $('link').classList.toggle('on', s.screens > 0);
    setText('linkText', s.screens ? 'Tablet vidí změny hned' : 'Tablet teď není připojený');
    if (seen && seen.build !== s.build && !draftWait) return location.reload();
    seen ??= s;
    // Something was changed on the tablet itself. What is being typed here must not be overwritten under the hands.
    if (draftWait || document.activeElement?.matches('input:not([type=radio]), textarea')) return;
    if (S.rev === s.rev && seen.srev === s.srev) return;
    queue = queue.then(async () => {
      const [settings] = await Promise.all([api('GET', '/api/settings'), loadConfig()]);
      S.settings = settings;
      seen = s;
      paintAll();
      if (editing && !fresh && !findButton(editing)) closeKey();
    }).catch(fail);
  } catch (err) { if (err.message !== 'pair') $('offline').hidden = false; }
}
setInterval(watch, 2000);
useColors(skyColors());
