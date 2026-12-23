// Moving between the pages and the home screen the way the user put it together.
import { $, el, svg } from './dom.js';
import { S, emit, on } from './state.js';
import { PAGES } from './tile.js';

$('nav').replaceChildren(...Object.entries(PAGES).map(([id, [name, icon]]) => {
  const b = el('button', '', svg(icon), el('span', '', name));
  b.dataset.go = id;
  b.onclick = () => go(id);
  return b;
}));
export function go(id) {
  if (S.editing && id !== 'home') { S.editing = false; emit('config'); }
  S.where = id;
  for (const b of $('nav').children) { if (b.dataset.go === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  for (const v of $('views').children) v.hidden = v.id !== 'v-' + id;
  $('deck').dataset.at = id;
  emit('go', id);
}
export function badge(id, on) { $('nav').querySelector(`[data-go=${id}]`).classList.toggle('badge', on); }

const WIDGETS = { clock: 'clock', voice: 'voice', player: 'player', gauges: 'gauges', forecast: 'nextHours', notices: 'recent', note: 'noteCard' };
on('config', () => {
  const { side, widgets, rail, note } = S.config.home;
  for (const [id, box] of Object.entries(WIDGETS)) { $(box).classList.toggle('gone', !widgets.includes(id)); $(box).dataset.widget = id; }
  $('side').append(...widgets.map((id) => $(WIDGETS[id])));
  $('v-home').classList.toggle('flip', side === 'right');
  $('v-home').classList.toggle('bare', !widgets.length);
  $('noteCard').textContent = note || 'Poznámku napíšeš v editoru na PC.';
  $('nav').append(...['home', ...rail].map((id) => $('nav').querySelector(`[data-go=${id}]`)));
  for (const b of $('nav').children) b.classList.toggle('gone', b.dataset.go !== 'home' && !rail.includes(b.dataset.go));
  if (S.where !== 'home' && !rail.includes(S.where)) go('home');
});
// The player takes what the other cards leave and picks the layout that fits there.
const FITS = [[330, 'full'], [224, 'small'], [170, 'lines'], [136, 'two'], [0, 'row']];
new ResizeObserver(([e]) => { const h = e.borderBoxSize[0].blockSize; if (h) $('player').dataset.fit = FITS.find(([from]) => h >= from)[1]; }).observe($('player'));
