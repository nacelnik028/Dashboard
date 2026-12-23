// Quiet mode with large clocks, and everything that happens once a second.
import { $, setText } from './dom.js';
import { S, emit, studio } from './state.js';

const LONG_GONE = 2 * 60000;
let touched = Date.now(), alone = false;
for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { touched = Date.now(); }, true);

// Other parts say here when the clocks must not cover them.
const reasons = [];
export const busyWith = (test) => reasons.push(test);

function rest() { $('ambient').hidden = false; tick(); }
export function wake() {
  touched = Date.now();
  if ($('ambient').hidden) return;
  $('ambient').hidden = true;
  alone = false;
  emit('wake');
}
$('rest').onclick = rest;
$('ambient').addEventListener('click', wake);

// Only touching the panel counts: the PC is mostly in use while the tablet just stands beside it.
function restIfIdle() {
  if (studio || !$('ambient').hidden || $('deck').hidden || reasons.some((busy) => busy())) return;
  // Without the PC there is nothing to press, so the clocks come soon and go away as soon as it is back.
  const gone = S.gone && Date.now() - Math.max(S.gone, touched) > LONG_GONE, limit = (S.settings?.ambient || 0) * 60000;
  if (!gone && (!limit || Date.now() - touched < limit)) return;
  // A half-edited button would be lost.
  if ($('editor').open) return;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  alone = !!gone;
  rest();
}

export function tick() {
  const d = new Date();
  const time = d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }), date = d.toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' });
  for (const id of ['time', 'railTime']) setText(id, time);
  setText('aTime', d.toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit', second: '2-digit' }));
  setText('date', date);
  setText('aNote', S.gone && Date.now() - S.gone > LONG_GONE ? 'PC je vypnuté' : '');
  // Drifts slowly so the same pixels are not lit for hours.
  const m = d.getHours() * 60 + d.getMinutes();
  $('aBox').style.transform = `translate(${Math.sin(m / 7) * 3}vw, ${Math.cos(m / 11) * 4}vh)`;
  if (d.getMinutes() === 0 && d.getSeconds() === 0) emit('hour');
  if (alone && !S.gone) wake();
  restIfIdle();
  emit('second');
}
// Right after each full second, so the seconds never skip.
export function startClock() { tick(); (function beat() { setTimeout(() => { tick(); beat(); }, 1005 - (Date.now() % 1000)); })(); }
