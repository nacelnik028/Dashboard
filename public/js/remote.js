// Remote control: touchpad, mouse buttons and keys.
import { $, el } from './dom.js';
import { api, fail } from './ui.js';
import { createPointer } from './pointer.js';

const REMOTE_KEYS = [
  ['Esc', 'Esc'], ['Tab', 'Tab'], ['Win', 'Win'], ['Alt+Tab', 'Alt+Tab'],
  ['Kopírovat', 'Ctrl+C'], ['Vložit', 'Ctrl+V'], ['Vyjmout', 'Ctrl+X'], ['Zpět', 'Ctrl+Z'],
  ['Zavřít okno', 'Alt+F4'], ['Nový panel', 'Ctrl+T'], ['Zavřít panel', 'Ctrl+W'], ['Celá obrazovka', 'F11'],
  ['Smazat', 'Backspace'], ['↑', 'Up'], ['Enter', 'Enter'], ['Mezerník', 'Space'],
  ['←', 'Left'], ['↓', 'Down'], ['→', 'Right'], ['Delete', 'Delete'],
];

$('remoteKeys').replaceChildren(...REMOTE_KEYS.map(([name, keys]) => {
  const b = el('button', '', name);
  b.onclick = () => api('POST', '/api/keys', { keys }).catch(fail);
  return b;
}));
$('typeForm').onsubmit = async (e) => {
  e.preventDefault();
  const text = $('typeText').value;
  if (!text) return;
  try { await api('POST', '/api/type', { text }); $('typeText').value = ''; } catch (err) { fail(err); }
};

// Four seconds are enough for the home network; anything later would only surprise.
const mouse = createPointer((m) => api('POST', '/api/mouse', m, 4000), fail);

const pad = $('touchpad'), fingers = new Map();
let most = 0, moved = false, began = 0;
pad.addEventListener('pointerdown', (e) => {
  pad.setPointerCapture(e.pointerId);
  if (!fingers.size) { most = 0; moved = false; began = Date.now(); }
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
  most = Math.max(most, fingers.size);
  pad.classList.add('held');
});
pad.addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  const dx = e.clientX - f.x, dy = e.clientY - f.y;
  if (!moved && Math.hypot(e.clientX - f.sx, e.clientY - f.sy) < 7) return;
  if (!moved) { moved = true; f.x = e.clientX; f.y = e.clientY; return; }
  f.x = e.clientX; f.y = e.clientY;
  if (fingers.size > 1) return mouse.move({ wheel: (dy * 5) / fingers.size, hwheel: (-dx * 5) / fingers.size });
  const boost = 1.3 + Math.min(1.7, Math.hypot(dx, dy) / 14);
  mouse.move({ dx: dx * boost, dy: dy * boost });
});
const lift = (e) => {
  if (!fingers.delete(e.pointerId) || fingers.size) return;
  pad.classList.remove('held');
  if (e.type === 'pointerup' && !moved && Date.now() - began < 400) mouse.click(most > 1 ? 2 : 0);
};
pad.addEventListener('pointerup', lift);
pad.addEventListener('pointercancel', lift);

// Real press and release, so a held button drags while another finger moves the pointer.
for (const [id, button] of [['clickL', 0], ['clickM', 1], ['clickR', 2]]) {
  const b = $(id);
  const up = () => { if (b.classList.contains('held')) { b.classList.remove('held'); mouse.up(button); } };
  b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); b.classList.add('held'); mouse.down(button); });
  for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, up);
  document.addEventListener('visibilitychange', () => { if (document.hidden) up(); });
  b.addEventListener('click', (e) => { if (!e.pointerType) mouse.click(button); });
}
