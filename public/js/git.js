// The card above the shortcuts: git of the project that is open in VS Code.
import { el, svg } from './dom.js';
import { S, on } from './state.js';
import { api } from './ui.js';

const EVERY = 2500;
const SIGNS = { new: ['+', 'nový'], edit: ['•', 'změněný'], gone: ['−', 'smazaný'], moved: ['→', 'přejmenovaný'], clash: ['!', 'konflikt'] };
const SAYS = {
  closed: ['VS Code není otevřený', 'Až ho na PC otevřeš, ukáže se tu git tvého projektu.'],
  nofolder: ['Bez složky', 'Ve VS Code není otevřená složka, kterou panel pozná.'],
  none: ['Není v gitu', 'Složka % nemá historii změn.'],
  failed: ['Git nejde přečíst', ''],
};
const commits = (n) => `${n} ${n === 1 ? 'commit' : n < 5 ? 'commity' : 'commitů'}`;

function ago(s) {
  if (s < 60) return 'před chvílí';
  if (s < 3600) return `před ${Math.floor(s / 60)} min`;
  if (s < 86400) return `před ${Math.floor(s / 3600)} h`;
  const days = Math.floor(s / 86400);
  return days === 1 ? 'před 1 dnem' : days < 60 ? `před ${days} dny` : new Date(Date.now() - s * 1000).toLocaleDateString('cs-CZ');
}
// Where the commits are, and whether something waits.
function sent(g) {
  if (!g.remote) return ['jen v tomhle PC', false];
  if (!g.branch) return ['mimo větev', false];
  if (!g.upstream) return ['větev ještě není nahraná', true];
  const waits = [g.ahead && `${commits(g.ahead)} k nahrání`, g.behind && `${commits(g.behind)} ke stažení`].filter(Boolean);
  return waits.length ? [waits.join(', '), true] : ['commity jsou nahrané', false];
}
// The name of a file matters more than its folder, so it goes first and is the last to be cut.
function row({ path, kind }) {
  const [sign, name] = SIGNS[kind], cut = path.lastIndexOf('/', path.length - 2) + 1, mark = el('b', '', sign);
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', name);
  return el('li', kind, mark, el('span', '', path.slice(cut), ...(cut ? [el('i', '', '  ' + path.slice(0, cut - 1))] : [])));
}
function list(title, { n, files }, nothing) {
  const rows = files.map(row);
  if (n > files.length) rows.push(el('li', 'nothing', `a dalších ${n - files.length}`));
  return el('div', 'list', el('h3', '', title, ...(n ? [el('span', '', String(n))] : [])), n ? el('ul', '', ...rows) : el('p', 'nothing', nothing));
}
function inside(g) {
  if (!g) return [];
  if (g.state !== 'git') {
    const [title, text] = SAYS[g.state];
    return [el('p', 'says', el('strong', '', title), g.why || text.replace('%', () => g.name))];
  }
  const [text, waits] = sent(g);
  return [
    el('header', '', el('strong', '', g.name), el('span', 'branch', svg('branch'), g.branch || 'bez větve'), el('span', waits ? 'sent waits' : 'sent', text)),
    el('div', 'lists', list('Půjde do commitu', g.staged, 'Zatím nic.'), list('Jen změněné', g.changed, 'Žádné další změny.')),
    el('p', 'last', g.last ? `Poslední commit: ${g.last.text}, ${ago(g.last.age)}` : 'Zatím bez commitu.'),
  ];
}

let now = null, shown = '', asked = 0;
export function gitCard() {
  const card = el('section', 'card git', ...inside(now));
  card.setAttribute('aria-label', 'Git');
  return card;
}
async function look() {
  if (S.where !== 'home' || !S.config?.pages[S.page]?.git || Date.now() - asked < EVERY) return;
  asked = Date.now();
  try { now = await api('GET', '/api/git', undefined, 10000); } catch { return; } // the panel itself says when the PC is gone
  // Drawn only when something else is to be seen, so a list keeps its place while it is being read.
  const fresh = inside(now).map((e) => e.outerHTML).join('');
  if (fresh === shown) return;
  shown = fresh;
  for (const card of document.querySelectorAll('.git')) card.replaceChildren(...inside(now));
}
on('state', look);
