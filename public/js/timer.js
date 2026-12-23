// Timer, study rounds and stopwatch. They live in this browser, so they run and ring even when the PC is off.
import { $, el, setText } from './dom.js';
import { S, on, studio } from './state.js';
import { api } from './ui.js';
import { go } from './home.js';
import { busyWith, wake } from './quiet.js';

const MODES = { down: 'Odpočet', focus: 'Učení', up: 'Stopky' };
const FOCUS = 25 * 60, REST = 5 * 60;
let T = { mode: 'down', length: 600, end: 0, left: 600, begun: 0, ran: 0, rest: false, rounds: 0 };
try { T = { ...T, ...JSON.parse(localStorage.getItem('timer') || '{}') }; } catch { /* start fresh */ }

export const running = () => (T.mode === 'up' ? T.begun > 0 : T.end > 0);
const timerValue = () => (T.mode === 'up' ? T.ran + (T.begun ? (Date.now() - T.begun) / 1000 : 0) : T.end ? Math.max(0, (T.end - Date.now()) / 1000) : T.left);
export const clockText = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
const saveTimer = () => { localStorage.setItem('timer', JSON.stringify(T)); paintTimer(); };

function setMode(mode) {
  T = { ...T, mode, end: 0, begun: 0, ran: 0, rest: false, rounds: 0, length: mode === 'focus' ? FOCUS : 600, left: mode === 'focus' ? FOCUS : 600 };
  saveTimer();
}
function setLength(s) { s = Math.max(60, Math.min(6 * 3600, s)); T = { ...T, length: s, left: s, end: T.end ? Date.now() + s * 1000 : 0 }; saveTimer(); }
function toggleTimer() {
  if (T.mode === 'up') T = T.begun ? { ...T, ran: timerValue(), begun: 0 } : { ...T, begun: Date.now() };
  else if (T.end) T = { ...T, left: timerValue(), end: 0 };
  else T = { ...T, end: Date.now() + (T.left || T.length) * 1000 };
  saveTimer();
}
function resetTimer() {
  if (T.mode === 'focus') return setMode('focus');
  T = { ...T, end: 0, begun: 0, ran: 0, left: T.length };
  saveTimer();
}
// ---------- Ringing ----------
// A browser plays nothing until the page has been touched, and a reload counts as a new page. So the sound is made ready with
// the very first touch, whatever it is for, and when there was none, the PC rings instead.
let sound = null, ringing = null;
function wakeSound() {
  sound ??= new AudioContext();
  if (sound.state !== 'running') sound.resume().catch(() => {});
}
for (const t of ['pointerdown', 'pointerup', 'keydown']) addEventListener(t, wakeSound, true);
function beep() {
  [0, .18, .36].forEach((d, i) => {
    const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime + d;
    o.frequency.value = [660, 880, 1100][i];
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    o.connect(g).connect(sound.destination); o.start(t); o.stop(t + .32);
  });
}
function ring(text) {
  if (studio) return;
  wake();
  $('alarmText').textContent = text;
  $('alarm').hidden = false;
  clearInterval(ringing);
  wakeSound();
  let n = 0;
  const once = () => {
    if (++n > 40) return stopRing();
    if (sound.state === 'running') beep(); else if (n % 2 === 0) api('POST', '/api/chime', {}, 4000).catch(() => {});
  };
  // A page that may play sounds without a touch, like the one in the tablet's own system, needs a moment to start.
  setTimeout(() => { if (!$('alarm').hidden) once(); }, 200);
  ringing = setInterval(once, 1500);
}
function stopRing() { clearInterval(ringing); $('alarm').hidden = true; }

function paintTimer() {
  if (T.mode !== 'up' && T.end && Date.now() >= T.end) {
    if (T.mode === 'focus') {
      const rest = !T.rest, length = rest ? REST : FOCUS;
      T = { ...T, rest, rounds: T.rounds + (rest ? 1 : 0), length, left: length, end: 0 };
      ring(rest ? 'Pauza, máš hotovo' : 'Konec pauzy');
    } else { T = { ...T, end: 0, left: T.length }; ring('Čas vypršel'); }
    localStorage.setItem('timer', JSON.stringify(T));
  }
  const v = timerValue(), text = clockText(T.mode === 'up' ? v : Math.ceil(v)), on = running();
  setText('timerPillText', text);
  $('timerPill').hidden = !on || S.where === 'timer';
  if (S.where !== 'timer') return;
  setText('timerLeft', text);
  setText('timerWhat', T.mode === 'focus' ? (T.rest ? 'Pauza' : 'Soustředění') : MODES[T.mode]);
  setText('timerNote', T.mode === 'focus' ? `hotová kola: ${T.rounds}` : T.end ? 'zazvoní v ' + new Date(T.end).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }) : '');
  $('ring').style.strokeDashoffset = 100 * (T.mode === 'up' ? 1 - (v % 60) / 60 : 1 - v / T.length);
  setText('timerGo', on ? 'Pozastavit' : (T.mode === 'up' ? T.ran : T.left < T.length) ? 'Pokračovat' : 'Spustit');
  for (const b of $('timerModes').children) b.setAttribute('aria-pressed', b.dataset.mode === T.mode);
  $('presets').hidden = T.mode !== 'down';
  for (const b of $('presets').children) if (b.dataset.min) b.setAttribute('aria-pressed', b.dataset.min * 60 === T.length);
}
$('timerModes').replaceChildren(...Object.entries(MODES).map(([m, name]) => { const b = el('button', '', name); b.dataset.mode = m; b.onclick = () => setMode(m); return b; }));
const step = (text, by) => { const b = el('button', 'soft', text); b.onclick = () => setLength((T.end ? timerValue() : T.left) + by); return b; };
$('presets').replaceChildren(...[1, 3, 5, 10, 15, 20, 30, 45, 60].map((m) => { const b = el('button', 'soft', `${m} min`); b.dataset.min = m; b.onclick = () => setLength(m * 60); return b; }),
  step('− 1 min', -60), step('+ 1 min', 60), step('+ 5 min', 300));
$('timerGo').onclick = toggleTimer;
$('timerReset').onclick = resetTimer;
$('timerPill').onclick = () => go('timer');
$('alarmStop').onclick = stopRing;
setInterval(paintTimer, 250);

// While something is counting down or ringing, the page must not be loaded again: it would lose the right to make a sound.
export const ticking = () => T.end > 0 || !$('alarm').hidden;
busyWith(() => (S.where === 'timer' && running()) || !$('alarm').hidden);
on('go', paintTimer);
