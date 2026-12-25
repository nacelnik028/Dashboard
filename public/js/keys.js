// The pages with buttons.
import { $, el, svg } from './dom.js';
import { S, emit, on, studio, tellEditor } from './state.js';
import { api, fail, sure } from './ui.js';
import { findButton } from './changes.js';
import { dress } from './tile.js';
import { RISKY } from './actions.js';
import { callKey } from './share.js';
import { gitCard } from './git.js';
import { editButton, editPage } from './edit.js';

function renderTabs() {
  const list = S.config.pages.map((p, i) => {
    const t = el('button', '', p.name);
    t.dataset.page = i;
    if (i === S.page) t.setAttribute('aria-current', 'page');
    t.onclick = () => { if (i === S.page && S.editing && !studio) return editPage(p.id); showPage(i, !studio); if (studio) tellEditor({ pick: 'page', page: i }); };
    return t;
  });
  if (S.editing && S.config.pages.length < 12) {
    const t = el('button', '', '+ Stránka');
    t.onclick = () => editPage(null);
    list.push(t);
  }
  $('tabs').replaceChildren(...list);
  $('edit').classList.toggle('on', S.editing);
  $('edit').setAttribute('aria-pressed', S.editing);
}
export function showPage(i, smooth = true) {
  S.page = Math.max(0, Math.min(i, S.config.pages.length - 1));
  $('pager').scrollTo({ left: S.page * $('pager').clientWidth, behavior: smooth ? 'smooth' : 'instant' });
  markTab();
}
function markTab() {
  for (const t of $('tabs').children) {
    if (t.dataset.page === undefined) continue;
    if (Number(t.dataset.page) === S.page) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  }
}
let settle;
$('pager').addEventListener('scroll', () => {
  clearTimeout(settle);
  settle = setTimeout(() => { if (S.where !== 'home') return; S.page = Math.round($('pager').scrollLeft / $('pager').clientWidth) || 0; markTab(); }, 90);
});

function render() {
  renderTabs();
  $('pager').classList.toggle('editing', S.editing);
  $('pager').replaceChildren(...S.config.pages.map((p, pi) => {
    const grid = el('div', 'keys');
    grid.dataset.page = pi;
    grid.dataset.id = p.id;
    grid.dataset.cols = p.cols || '';
    if (p.git) grid.append(gitCard());
    grid.append(...p.buttons.map((b) => {
      const k = el('button', 'key');
      k.dataset.id = b.id;
      if (b.type === 'action') k.dataset.act = b.action;
      if (b.type === 'voice') k.dataset.channel = b.channel;
      if (b.type === 'sound') k.dataset.sound = b.sound;
      dress(k, b);
      k.onclick = () => { if (!S.editing) press(b, k); };
      return k;
    }));
    if (S.editing) {
      const add = el('button', 'key add', el('span', 'glyph', svg('add')), el('span', 'name', 'Přidat'));
      add.onclick = () => { S.page = pi; editButton(null); };
      grid.append(add);
    } else if (!p.buttons.length) grid.append(el('p', 'empty', 'Stránka je prázdná. Tlačítka přidáš přes Upravit.'));
    return grid;
  }));
  layoutKeys();
  showPage(S.page, false);
  paintKeys();
}

// Picks the number of columns that makes the tiles closest to a comfortable, slightly wide square.
export function layoutKeys() {
  const w = $('pager').clientWidth, all = $('pager').clientHeight, gap = 14;
  if (!w) return;
  for (const grid of $('pager').children) {
    const git = grid.querySelector('.git'), n = Math.max(1, grid.children.length - (git ? 1 : 0)), h = all - (git ? git.offsetHeight + gap : 0);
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
new ResizeObserver(() => { layoutKeys(); if (S.config && S.where === 'home') showPage(S.page, false); }).observe($('pager'));

async function press(b, k) {
  if (b.type === 'action' && RISKY[b.action] && !(await sure(...RISKY[b.action]))) return;
  if (b.type === 'series' && b.steps.some((s) => RISKY[findButton(s.button)?.action]) && !(await sure(`Spustit ${b.label}?`, 'Série PC uspí, restartuje nebo vypne.', 'Spustit'))) return;
  if (b.type === 'action' && (b.action === 'discordCamera' || b.action === 'discordShare') && S.dc.channel) return callKey(b.action);
  k.classList.add('busy');
  // The PC answers only after the whole series, with all its waiting.
  const waits = (b.steps || []).reduce((sum, s) => sum + (s.wait || 0), 0);
  try { await api('POST', '/api/press', { id: b.id }, 60000 + waits * 1000); k.classList.add('done'); setTimeout(() => k.classList.remove('done'), 450); emit('refresh'); }
  catch (e) { fail(e); } finally { k.classList.remove('busy'); }
}
function paintKeys() {
  for (const k of document.querySelectorAll('.key[data-channel]')) k.classList.toggle('joined', S.dc.channel?.id === k.dataset.channel);
  for (const k of document.querySelectorAll('.key[data-act]')) {
    const a = k.dataset.act;
    k.classList.toggle('off', (a === 'mic' && S.live.mic === 'muted') || (a === 'mute' && !!S.live.muted) || (a === 'discordMute' && !!S.dc.mute) || (a === 'discordDeaf' && !!S.dc.deaf));
    k.classList.toggle('joined', (a === 'discordCamera' && !!S.dc.camera) || (a === 'discordShare' && !!S.dc.sharing));
  }
}

$('edit').onclick = () => { S.editing = !S.editing; render(); };
// A tap beside the tiles ends the editing. A tile dragged with a mouse ends in a click there too, so the start counts as well.
export const onTiles = (e) => !!e.target.closest?.('.key, #tabs button, #edit');
let besideTiles = false;
addEventListener('pointerdown', (e) => { besideTiles = !onTiles(e); }, true);
$('deck').addEventListener('click', (e) => { if (S.editing && !studio && besideTiles && !onTiles(e)) { S.editing = false; render(); } });

on('config', render);
on('go', (id) => { if (id === 'home') { layoutKeys(); showPage(S.page, false); } });
on('state', paintKeys);
on('discord', paintKeys);
