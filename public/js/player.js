// Everything on the home screen and in the bottom bar that follows the PC: music, volume, gauges and the battery of the tablet.
import { $, el, setIcon, setText } from './dom.js';
import { S, on, studio, tellEditor } from './state.js';
import { api, fail, pump, slider, toast } from './ui.js';
import { THEMES, pictureColors, skyColors, useColors } from './colors.js';
import { act } from './actions.js';
import { go } from './home.js';
import { clockText } from './timer.js';

// ---------- Colours of the panel ----------
let coverColors = [];
export function paintColors() {
  const theme = S.settings?.theme || 'music';
  let c = THEMES[theme][1] || (theme === 'music' && $('art').hidden === false && coverColors.length ? coverColors : skyColors());
  // One or two colours in a cover are common; the missing ones are its neighbours.
  c = [c[0], c[1] || `color-mix(in oklch, ${c[0]} 70%, #4a4a8c)`, c[2] || `color-mix(in oklch, ${c[0]} 55%, #20304a)`];
  useColors(c);
  if (studio) tellEditor({ colors: c });
}

// ---------- Fixed controls ----------
for (const e of document.querySelectorAll('[data-action]')) e.addEventListener('click', () => act(e.dataset.action));

const sendVolume = pump((v) => api('POST', '/api/volume', { value: v }));
const volume = slider($('volume'), { onInput: (v) => { volNum.textContent = v; sendVolume(v); } });
const volNum = el('output', 'num');
$('volume').append(volNum);

let song = null;
const seek = slider($('seek'), { text: clockText, onInput: (v) => setText('posNow', clockText(v)), onDone: async (v) => {
  if (!song?.seek) return;
  song = { ...song, position: v, at: Date.now() };
  try { await api('POST', '/api/seek', { position: v }); } catch (e) { fail(e); }
} });
function paintProgress() {
  $('progress').hidden = !song?.length;
  if (!song?.length || seek.held) return;
  const at = Math.min(song.length, song.position + (song.playing ? (Date.now() - song.at) / 1000 : 0));
  seek.max(song.length);
  seek.set(at);
  setText('posNow', clockText(at));
  setText('posEnd', clockText(song.length));
}

// ---------- Live data ----------
const G = {};
for (const [id, name] of [['cpu', 'CPU'], ['gpu', 'GPU'], ['ram', 'RAM'], ['vram', 'VRAM']]) {
  const box = el('span', 'gauge');
  box.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="rail-ring" cx="32" cy="32" r="28"/><circle class="ring" cx="32" cy="32" r="28" pathLength="100"/></svg>';
  G[id] = { box, num: el('b'), note: el('small', '', name), name };
  box.append(G[id].num, G[id].note);
  $('gauges').append(box);
}
$('gauges').onclick = () => go('perf');
function gauge(id, percent, note, hot) {
  const g = G[id];
  g.box.hidden = percent == null || !S.config.home.gauges.includes(id);
  if (g.box.hidden) return;
  g.box.querySelector('.ring').style.strokeDashoffset = 100 - percent;
  g.num.textContent = percent;
  g.note.textContent = note || g.name;
  g.box.classList.toggle('hot', !!hot);
}

function paintGauges(s) {
  const g = s.gpu;
  gauge('cpu', s.cpu, '', s.cpu >= 90);
  gauge('gpu', g?.percent, g && `GPU ${g.temp}°`, g?.temp >= 83);
  gauge('ram', s.ram?.percent, '', s.ram?.percent >= 90);
  gauge('vram', g ? Math.round(100 * g.used / g.total) : null, '', g && g.used / g.total >= .95);
}
on('config', () => { if (S.live.ram) paintGauges(S.live); });

function paint(s) {
  paintGauges(s);
  const m = s.media, nothing = s.silent ? 'Nevím, co hraje' : 'Nic nehraje';
  song = m ? { ...m, at: Date.now() } : null;
  setText('title', m?.title || nothing);
  setText('artist', m?.artist || (m || s.silent ? '' : 'Pusť si něco na PC'));
  setText('miniTitle', m?.title || nothing);
  setText('miniArtist', m?.artist || '');
  for (const b of document.querySelectorAll('[data-play]')) setIcon(b, m?.playing ? 'pause' : 'play');
  const src = m?.art ? '/api/art?k=' + m.art : '';
  if ($('art').hidden !== !src) { $('art').hidden = !src; paintColors(); }
  $('miniArt').hidden = !src;
  if (src && $('art').getAttribute('src') !== src) for (const id of ['art', 'miniArt']) $(id).src = src;
  paintProgress();

  if (s.volume != null && !volume.held && sendVolume.quiet()) { volume.set(s.volume); volNum.textContent = s.volume; }
  $('volume').setAttribute('aria-disabled', s.volume == null);
  $('mute').classList.toggle('off', s.muted);
  $('volume').classList.toggle('off', s.muted);
  setIcon($('mute'), s.muted ? 'speakerOff' : 'speaker');
  $('mic').hidden = !s.mic;
  $('mic').classList.toggle('off', s.mic === 'muted');
  setIcon($('micIcon'), s.mic === 'muted' ? 'micOff' : 'mic');
  setText('micText', s.mic === 'muted' ? 'Ztlumený' : 'Mikrofon');
  paintBattery(s.tablet);
}
$('art').addEventListener('load', () => { coverColors = pictureColors($('art')); paintColors(); });

let ownBattery = null, warned = false;
// Works only where the browser trusts the page (on the PC itself); the tablet's own system reports its battery to the PC instead.
navigator.getBattery?.().then((b) => {
  const read = () => { ownBattery = b.charging && b.level === 1 && b.dischargingTime === Infinity ? null : { battery: Math.round(b.level * 100), charging: b.charging }; };
  read();
  for (const t of ['levelchange', 'chargingchange']) b.addEventListener(t, read);
}).catch(() => {});
function paintBattery(tablet) {
  const b = tablet || ownBattery;
  $('battery').hidden = !b;
  if (!b) return;
  const low = b.battery <= 15 && !b.charging;
  $('battery').classList.toggle('low', low);
  $('battery').classList.toggle('charging', b.charging);
  $('battery').style.setProperty('--at', b.battery / 100);
  setText('batteryNum', b.battery + ' %');
  $('battery').setAttribute('aria-label', `Baterie tabletu ${b.battery} %${b.charging ? ', nabíjí se' : ''}`);
  if (low && !warned) toast(`Tablet má už jen ${b.battery} % baterie.`);
  warned = low;
}

on('state', paint);
on('settings', paintColors);
on('hour', paintColors);
on('second', paintProgress);
