// Editor: which programs bring a page to the front of the panel.
import { $, el } from './dom.js';
import { S } from './state.js';
import { api, toast } from './ui.js';
import { plain } from './keyform.js';

const ANY = 'Jakákoli hra', MOST = 20;
let apps = null, change = () => {};

// `save` runs a change on the whole layout with the page that is open.
export function startPageApps(save) { change = save; }
const without = (p, id) => { p.apps = (p.apps || []).filter((a) => a.id !== id); };

export function paintPageApps(p) {
  const chip = (name, off) => {
    const b = el('button', 'chip', name, el('span', 'x', '×'));
    b.setAttribute('aria-label', 'Odebrat ' + name);
    b.onclick = () => change(off);
    return b;
  };
  $('pageApps').replaceChildren(...(p.games ? [chip(ANY, (own) => { delete own.games; })] : []), ...(p.apps || []).map((a) => chip(a.name, (own) => without(own, a.id))));
  $('pageApps').hidden = !$('pageApps').children.length;
}

// One program can open only one page, so it leaves the page it had before.
function add(name, has, put, drop) {
  $('pageAppFind').value = '';
  $('pageAppList').hidden = true;
  const before = S.config.pages.find((p, i) => i !== S.page && has(p));
  if (before) toast(`${name} teď otevírá tuhle stránku místo stránky ${before.name}.`);
  change((own, all) => { all.forEach(drop); put(own); });
}
async function find() {
  const q = plain($('pageAppFind').value.trim()), box = $('pageAppList');
  box.hidden = false;
  if (!apps) {
    box.textContent = 'Načítám aplikace…';
    try { apps = await api('GET', '/api/apps'); } catch { box.textContent = 'Aplikace se nepodařilo načíst.'; return; }
    if (box.hidden) return;
    return find();
  }
  const p = S.config.pages[S.page], own = p.apps || [];
  const option = (name, press) => { const b = el('button', '', el('span', '', name)); b.onclick = press; return b; };
  const hits = own.length >= MOST ? [] : apps.filter((a) => plain(a.name).includes(q) && !own.some((x) => x.id === a.id));
  box.replaceChildren(
    ...(!p.games && plain(ANY).includes(q) ? [option(ANY, () => add(ANY, (x) => x.games, (x) => { x.games = true; }, (x) => { delete x.games; }))] : []),
    ...hits.map((a) => option(a.name, () => add(a.name, (x) => x.apps?.some((y) => y.id === a.id), (x) => { x.apps = [...(x.apps || []), { id: a.id, name: a.name }]; }, (x) => without(x, a.id)))));
  if (!box.children.length) box.textContent = own.length >= MOST ? 'Víc aplikací už se k jedné stránce nevejde.' : 'Nic takového na PC není.';
}
$('pageAppFind').addEventListener('input', find);
$('pageAppFind').addEventListener('focus', find);
addEventListener('pointerdown', (e) => { if (!e.target.closest('#pageOpens')) $('pageAppList').hidden = true; });
