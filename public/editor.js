'use strict';
// Editor on the PC. The panel itself runs in the frame as a live preview; every change is saved at once and the tablet follows.
const SECTIONS = { home: ['Domů', 'home'], keys: ['Tlačítka', 'tiles'], settings: ['Nastavení', 'gear'] };
const WIDGET_NAMES = {
  clock: ['Hodiny a datum', 'timer', 'i s počasím'], voice: ['Hovor na Discordu', 'discord', 'objeví se, když v něm jsi'], player: ['Hudba', 'note', 'co hraje a ovládání'],
  gauges: ['Výkon PC', 'pulse', 'procesor, grafika, paměť'], forecast: ['Předpověď počasí', 'sunCloud', 'na dalších pár hodin'],
  notices: ['Oznámení z PC', 'bell', 'poslední zprávy'], note: ['Poznámka', 'pencil', 'vlastní text'],
};
const GAUGE_NAMES = { cpu: 'Procesor', gpu: 'Grafika', ram: 'Paměť', vram: 'Paměť grafiky' };
const frame = $('frame');
const tellPanel = (msg) => frame.contentWindow.postMessage(msg, location.origin);
let section = 'home', page = 0, editing = null; // editing: id of the button in the form

for (const e of document.querySelectorAll('[data-icon]')) setIcon(e, e.dataset.icon);

// ---------- Saving ----------
const undos = [];
function remember(step, tag = '') {
  const last = undos.at(-1);
  // Typing one text is one step back, not one for every letter.
  if (tag && last?.tag === tag && Date.now() - last.at < 4000) { last.at = Date.now(); return; }
  undos.push({ ...step, tag, at: Date.now() });
  if (undos.length > 60) undos.shift();
  $('undo').disabled = false;
}
let queue = Promise.resolve();
function commit(edit, tag) {
  queue = queue.then(async () => {
    const before = config, next = structuredClone(config);
    if (edit(next) === false) return;
    config = await api('PUT', '/api/config', next);
    remember({ config: before }, tag);
    $('editError').textContent = '';
    tellPanel({ refresh: true, page, chosen: editing });
  }).catch((e) => { if (section === 'keys' && editing) $('editError').textContent = e.message; else fail(e); });
  return queue;
}
$('undo').onclick = () => {
  clearTimeout(draftWait);
  queue = queue.then(async () => {
    const step = undos.pop();
    $('undo').disabled = !undos.length;
    if (!step) return;
    if (step.config) config = await api('PUT', '/api/config', step.config);
    if (step.settings) settings = await api('PUT', '/api/settings', step.settings);
    paintAll();
    if (editing) { if (findButton(editing)) openKey(page, editing); else closeKey(); }
    tellPanel({ refresh: true, page, chosen: editing });
  }).catch(fail);
};
addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !e.target.matches('input, textarea')) { e.preventDefault(); $('undo').click(); }
});
hooks.settings = (before) => { remember({ settings: before }); paintHome(); tellPanel({ refresh: true }); };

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
  if (id === 'settings') listNoticeApps().catch(fail);
}
function paintAll() { paintSettings(); paintHome(); paintKeysPage(); }

// ---------- Lists that are put in order by hand ----------
// Rows that are on come first and in order; the switched off ones wait below.
function sortlist(box, names, on, save) {
  const order = () => [...box.children].filter((li) => li.querySelector('.switch').getAttribute('aria-checked') === 'true').map((li) => li.dataset.id);
  box.replaceChildren(...[...on, ...Object.keys(names).filter((id) => !on.includes(id))].map((id) => {
    const [name, icon, note] = names[id], used = on.includes(id);
    const grip = el('button', 'grip', svg('grip')), sw = el('button', 'switch');
    grip.setAttribute('aria-label', `Přesunout: ${name}. Šipkami nahoru a dolů.`);
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', used);
    sw.setAttribute('aria-label', name);
    sw.onclick = () => { sw.setAttribute('aria-checked', !used); save(order()); };
    const li = el('li', used ? '' : 'off', grip, el('span', 'sign', svg(icon)), el('span', 'what2', el('b', '', name), ...(note ? [el('small', '', note)] : [])), sw);
    li.dataset.id = id;
    const swap = (to, after) => {
      const top = to.offsetTop;
      // The neighbour moves, never the held row: taking it out of the page would let go of the pointer.
      li[after ? 'before' : 'after'](to);
      to.animate([{ transform: `translateY(${top - to.offsetTop}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    };
    let start = null;
    grip.onpointerdown = (e) => { if (e.button) return; grip.setPointerCapture(e.pointerId); start = order().join(); li.classList.add('held'); };
    grip.onpointermove = (e) => {
      if (start === null) return;
      const y = e.clientY - box.getBoundingClientRect().top + box.firstChild.offsetTop, middle = (x) => x.offsetTop + x.offsetHeight / 2;
      for (let up; (up = li.previousElementSibling) && y < middle(up);) swap(up, false);
      for (let down; (down = li.nextElementSibling) && !down.classList.contains('off') && y > middle(down);) swap(down, true);
    };
    grip.onpointerup = grip.onpointercancel = () => { if (start === null) return; li.classList.remove('held'); const now = order(); if (now.join() !== start) save(now); start = null; };
    grip.onkeydown = (e) => {
      const to = e.key === 'ArrowUp' ? li.previousElementSibling : e.key === 'ArrowDown' ? li.nextElementSibling : null;
      if (!to || to.classList.contains('off')) return;
      e.preventDefault();
      swap(to, e.key === 'ArrowDown');
      save(order(), true);
    };
    return li;
  }));
}

// ---------- Home screen ----------
function segment(box, list, press) {
  box.replaceChildren(...list.map(([v, name]) => { const b = el('button', '', name); b.dataset.v = v; b.onclick = () => press(v); return b; }));
}
const mark = (box, v) => { for (const b of box.children) b.setAttribute('aria-pressed', b.dataset.v === String(v)); };
const homeSet = (patch, tag) => commit((c) => { Object.assign(c.home, patch); }, tag);
segment($('sides'), [['left', 'Vlevo'], ['right', 'Vpravo']], (v) => homeSet({ side: v }).then(paintHome));
function paintHome() {
  const h = config.home;
  // Moving a row with the keyboard must not rebuild the list under the finger.
  const saveList = (key) => (list, keep) => homeSet({ [key]: list }).then(() => { if (!keep) paintHome(); });
  const names = settings.city ? WIDGET_NAMES : { ...WIDGET_NAMES, forecast: ['Předpověď počasí', 'sunCloud', 'nejdřív vyber město v Nastavení'] };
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
segment($('cols'), [['', 'Auto'], ...[3, 4, 5, 6, 7].map((n) => [n, String(n)])], (v) => commit((c) => { if (v) c.pages[page].cols = v; else delete c.pages[page].cols; }).then(paintKeysPage));
function paintKeysPage() {
  page = Math.max(0, Math.min(page, config.pages.length - 1));
  const p = config.pages[page];
  $('pageTabs').replaceChildren(...config.pages.map((x, i) => {
    const b = el('button', 'chip', x.name);
    b.setAttribute('aria-pressed', i === page);
    b.onclick = () => openPage(i);
    return b;
  }));
  if (config.pages.length < 12) {
    const add = el('button', 'chip', '+ Stránka');
    add.onclick = async () => { closeKey(); await commit((c) => { c.pages.push({ name: 'Nová stránka', buttons: [] }); page = c.pages.length - 1; }); paintKeysPage(); $('pName').select(); };
    $('pageTabs').append(add);
  }
  if (document.activeElement !== $('pName')) $('pName').value = p.name;
  mark($('cols'), p.cols || '');
  $('pageLeft').hidden = $('pageRight').hidden = $('pageRemove').hidden = config.pages.length < 2;
  $('pageLeft').disabled = page === 0;
  $('pageRight').disabled = page === config.pages.length - 1;
}
function openPage(i) { closeKey(); page = i; paintKeysPage(); tellPanel({ page, chosen: null }); }
const sendName = later((at, name) => { if (name.trim()) commit((c) => { if (c.pages[at]) c.pages[at].name = name; }, 'page' + at).then(paintKeysPage); });
$('pName').addEventListener('input', () => sendName(page, $('pName').value));
const movePage = (by) => commit((c) => { const [p] = c.pages.splice(page, 1); page += by; c.pages.splice(page, 0, p); }).then(paintKeysPage);
$('pageLeft').onclick = () => movePage(-1);
$('pageRight').onclick = () => movePage(1);
$('pageRemove').onclick = async () => {
  const p = config.pages[page];
  if (p.buttons.length && !(await sure(`Smazat stránku ${p.name}?`, 'Zmizí i její tlačítka. Vrátit to jde tlačítkem Vrátit změnu.', 'Smazat'))) return;
  await commit((c) => { c.pages.splice(page, 1); page = Math.max(0, page - 1); });
  paintKeysPage();
};

// ---------- One button ----------
let draftWait = null, fresh = false;
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');
function openKey(p, id) {
  flushDraft();
  show('keys');
  page = p;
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
  tellPanel({ page, chosen: editing });
}
function closeKey() {
  if (!editing) return;
  flushDraft();
  editing = null;
  $('pageBox').hidden = false;
  $('keyBox').hidden = true;
  tellPanel({ chosen: null });
}
hooks.draft = () => { clearTimeout(draftWait); draftWait = setTimeout(saveDraft, 350); };
function flushDraft() { if (draftWait) saveDraft(); }
function saveDraft() {
  clearTimeout(draftWait);
  draftWait = null;
  if (!editing) return;
  let b;
  try { b = readForm(); if (!b.label.trim()) throw new Error('Tlačítko potřebuje název.'); }
  // A new button is not finished yet, so there is nothing to complain about.
  catch (e) { $('editError').textContent = fresh ? '' : e.message; return; }
  const id = editing, at = page;
  commit((c) => {
    for (const p of c.pages) { const i = p.buttons.findIndex((x) => x.id === id); if (i >= 0) { p.buttons[i] = b; return; } }
    if (!fresh && editing === id) return false; // deleted on the tablet in the meantime
    c.pages[at].buttons.push(b);
  }, 'key' + id).then(() => { if (editing === id && findButton(id)) { fresh = false; $('keyRemove').hidden = $('keyCopy').hidden = false; } });
}
$('addKey').onclick = () => openKey(page, null);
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
  await commit((c) => { for (const p of c.pages) { const i = p.buttons.findIndex((b) => b.id === from); if (i >= 0) { p.buttons.splice(i + 1, 0, { ...p.buttons[i], id }); return; } } });
  if (findButton(id)) openKey(page, id);
};

// ---------- Preview ----------
function fit() {
  const w = $('bench').clientWidth - 24, h = $('bench').clientHeight - 24, s = Math.max(.2, Math.min(1.25, w / 1280, h / 853));
  $('tablet').style.width = 1280 * s + 'px';
  $('tablet').style.height = 853 * s + 'px';
  frame.style.transform = `scale(${s})`;
}
new ResizeObserver(fit).observe($('bench'));
const colorsOf = (c) => c.forEach((v, i) => document.documentElement.style.setProperty('--c' + (i + 1), v));
addEventListener('message', async (e) => {
  if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
  const m = e.data;
  if (m.colors) colorsOf(m.colors);
  if (m.ready) await start();
  if (!config) return;
  if (m.saved) {
    remember({ config: m.saved });
    queue = queue.then(async () => { config = await api('GET', '/api/config'); paintKeysPage(); }).catch(fail);
  }
  if (m.pick === 'button') openKey(m.page, m.id);
  if (m.pick === 'page') { show('keys'); openPage(m.page); }
  if (m.pick === 'widget') { show('home'); flash($('widgetList'), m.id); }
  if (m.pick === 'rail') { show('home'); flash($('railList'), m.id); }
  if (m.pick === 'settings') show('settings');
  if (m.pick === 'nothing') closeKey();
});

// ---------- Start and staying up to date ----------
function showPair() { $('desk').classList.add('locked'); }
let seen = null;
async function start() {
  [config, settings] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/settings')]);
  $('desk').classList.remove('locked');
  paintAll();
  show(section);
  watch();
}
async function watch() {
  if ($('desk').classList.contains('locked')) return;
  try {
    const s = await api('GET', '/api/state');
    $('offline').hidden = true;
    $('link').classList.toggle('on', s.screens > 0);
    setText('linkText', s.screens ? 'Tablet vidí změny hned' : 'Tablet teď není připojený');
    if (seen && seen.build !== s.build && !draftWait) return location.reload();
    // Something was changed on the tablet itself.
    const typing = document.activeElement?.matches('input:not([type=radio]), textarea');
    if (seen && (seen.rev !== s.rev || seen.srev !== s.srev) && !typing && !draftWait) {
      queue = queue.then(async () => {
        const [c, t] = await Promise.all([api('GET', '/api/config'), api('GET', '/api/settings')]);
        if (JSON.stringify([c, t]) === JSON.stringify([config, settings])) return;
        config = c; settings = t;
        paintAll();
        if (editing && !fresh && !findButton(editing)) closeKey();
      }).catch(fail);
    }
    if (!typing) seen = s; else if (seen) seen.build = s.build;
    seen ??= s;
  } catch (e) { if (e.message !== 'pair') $('offline').hidden = false; }
}
setInterval(watch, 2000);
colorsOf(skyColors());
