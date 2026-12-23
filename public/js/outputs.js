// Where the PC plays: a button in the bottom bar and the choice on the sound page.
import { $, el, setIcon, setText, svg } from './dom.js';
import { S, emit, on } from './state.js';
import { api, fail } from './ui.js';

// Windows names outputs "Sluchátka (2 - HyperX)": keep the product, which for monitors is the first half.
function shortName(o) {
  const [, kind, maker] = /^(.*?) \((?:\d+ ?- ?)?(.*)\)$/.exec(o.name) || [, o.name, ''];
  return maker && /^(reproduktor|sluch|speaker|headphone|headset|digit|realtek)/i.test(kind) ? maker : kind;
}
const iconOf = (o) => (/sluch|head|earphone|buds/i.test(o.name) ? 'phones' : /nvidia|amd high|display|hdmi/i.test(o.name) ? 'desktop' : 'speaker');

async function use(o) {
  try { await api('POST', '/api/output', { device: o.id }); emit('refresh'); } catch (e) { fail(e); }
}
function choice(o, cls, ...inside) {
  const b = el('button', cls, ...inside);
  b.title = o.name;
  b.onclick = () => { $('outputPick').close(); if (!o.current) use(o); };
  return b;
}

let shown = '';
on('state', (s) => {
  const list = s.outputs || [], key = JSON.stringify(list);
  if (key === shown) return;
  shown = key;
  const now = list.find((o) => o.current);
  $('output').hidden = list.length < 2 || !now;
  if (now) {
    setIcon($('outputIcon'), iconOf(now));
    setText('outputText', shortName(now));
    $('output').setAttribute('aria-label', `Zvuk hraje: ${shortName(now)}. Přepnout`);
  }
  $('outputs').replaceChildren(...list.map((o) => { const b = choice(o, 'chip', shortName(o)); b.setAttribute('aria-pressed', o.current); return b; }));
  $('outputList').replaceChildren(...list.map((o) => { const b = choice(o, '', svg(iconOf(o)), el('span', '', shortName(o))); b.setAttribute('aria-pressed', o.current); return b; }));
});
$('output').onclick = () => {
  const list = S.live.outputs || [];
  if (list.length === 2) use(list.find((o) => !o.current)); else $('outputPick').showModal();
};
