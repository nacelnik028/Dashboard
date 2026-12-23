// Notifications from the PC: banners that slide in, the list behind the bell and the card on the home screen.
import { $, el, svg } from './dom.js';
import { S, on } from './state.js';
import { wake } from './quiet.js';

let notes = { access: true, list: [] }, unread = new Set();
const noticeTime = (at) => {
  const d = new Date(at), time = d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : d.toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' }) + ' ' + time;
};
function noticeIcon(n) {
  const box = el('span', 'nico'), img = new Image();
  img.alt = '';
  img.onerror = () => box.replaceChildren(svg('bell'));
  img.src = '/api/notices/icon?app=' + encodeURIComponent(n.app);
  box.append(img);
  return box;
}
function noticeCard(n, tag = 'div') {
  const head = el('span', 'nhead', el('span', 'napp', n.name), el('time', '', noticeTime(n.at)));
  const body = el('span', 'nbody', head);
  if (n.title) body.append(el('strong', '', n.title));
  if (n.text) body.append(el('span', 'ntext', n.text));
  if (!n.title && !n.text) body.append(el('strong', '', 'Nové oznámení'));
  return el(tag, 'nitem', noticeIcon(n), body);
}

function banner(n) {
  const b = noticeCard(n, 'button');
  b.classList.add('banner');
  const away = () => { clearTimeout(timer); b.classList.add('going'); setTimeout(() => b.remove(), 260); };
  const timer = setTimeout(away, 8000);
  b.onclick = () => { away(); wake(); openNotices(); };
  // A flick up or to the side puts the banner away without opening anything.
  let from = null;
  b.onpointerdown = (e) => { from = { x: e.clientX, y: e.clientY }; };
  b.onpointermove = (e) => { if (from && (from.y - e.clientY > 24 || Math.abs(e.clientX - from.x) > 50)) { from = null; b.onclick = null; away(); } };
  $('banners').prepend(b);
  while ($('banners').children.length > 3) $('banners').lastChild.remove();
}

function gotNotices({ fresh, ...view }) {
  notes = view;
  const now = new Set(view.list.map((n) => n.id));
  unread = new Set([...unread, ...fresh].filter((id) => now.has(id)));
  for (const n of view.list.filter((x) => fresh.includes(x.id)).reverse()) banner(n);
  paintNotices();
}
function paintNotices() {
  if ($('noticeList').open) unread.clear();
  $('openNotices').hidden = S.settings?.notify === 'off';
  $('openNotices').classList.toggle('badge', unread.size > 0);
  $('openNotices').setAttribute('aria-label', unread.size ? `Oznámení z PC, nových: ${unread.size}` : 'Oznámení z PC');
  const none = S.settings?.notify === 'off' ? 'Oznámení jsou vypnutá v nastavení.' : notes.access ? 'Žádná oznámení.' : 'Windows panelu oznámení neukážou. Povol to na PC v Nastavení, Soukromí a zabezpečení, Oznámení.';
  if ($('noticeList').open) $('noticeItems').replaceChildren(...(notes.list.length ? notes.list.map((n) => noticeCard(n)) : [el('p', 'hint', none)]));
  if (!$('recent').classList.contains('gone')) $('recent').replaceChildren(...(notes.list.length ? notes.list.slice(0, 6).map((n) => noticeCard(n, 'span')) : [el('p', 'hint', none)]));
}
function openNotices() {
  if (document.querySelector('dialog[open]')) return;
  $('noticeList').showModal();
  paintNotices();
}
$('openNotices').onclick = $('recent').onclick = openNotices;
on('notices', gotNotices);
on('settings', paintNotices);
on('config', paintNotices);
