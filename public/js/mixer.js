// Sound mixer.
import { $, el, setIcon, svg } from './dom.js';
import { S, emit, on } from './state.js';
import { api, fail, pump, slider } from './ui.js';
import { pictureColors } from './colors.js';
import { act } from './actions.js';

const faders = new Map();   // id -> { box, ctl, send, app }
const heard = new Set();    // programs that have played since the page opened stay in front
let mixTimer = null, outputsKey = '';

function fader(id, name, icon, onVolume, onMute) {
  const box = el('div', 'fader');
  const bar = el('div', 'slider tall');
  bar.setAttribute('aria-label', 'Hlasitost: ' + name);
  const level = el('b', 'level'), num = el('output', 'num');
  bar.append(level, num, icon);
  const mute = el('button', 'round');
  mute.setAttribute('aria-label', 'Ztlumit: ' + name);
  mute.onclick = () => onMute(!box.classList.contains('off'));
  box.append(bar, el('span', 'name', name), mute);
  const send = pump(onVolume);
  const ctl = slider(bar, { vertical: true, onInput: (v) => { num.textContent = v; send(v); } });
  return {
    box,
    paint(volume, muted, peak) {
      if (!ctl.held && send.quiet()) { ctl.set(volume); num.textContent = volume; }
      box.classList.toggle('off', muted);
      setIcon(mute, muted ? 'speakerOff' : 'speaker');
      // Loudness is heard logarithmically, so show it that way: -48 dB is the bottom.
      const db = peak > 0 ? Math.max(0, 1 + (20 * Math.log10(peak)) / 48) : 0;
      level.style.transform = `scaleY(${muted ? 0 : db})`;
    },
  };
}

function appIcon(a) {
  const wrap = el('span', 'ico');
  if (a.id === 'system') { wrap.append(svg('desktop')); return wrap; }
  const img = new Image();
  img.alt = '';
  img.onload = () => { const c = pictureColors(img)[0]; if (c) wrap.closest('.slider')?.style.setProperty('--tint', c); };
  img.onerror = () => wrap.replaceChildren(svg('note'));
  img.src = '/api/mixer/icon?id=' + a.id;
  wrap.append(img);
  return wrap;
}

function paintMixer(m) {
  if (!faders.has('all')) {
    const all = el('span', 'ico', svg('speaker'));
    faders.set('all', fader('all', 'Celý počítač', all, (v) => api('POST', '/api/volume', { value: v }), () => act('mute')));
    faders.get('all').box.classList.add('master');
  }
  faders.get('all').paint(S.live.volume ?? 0, !!S.live.muted, m.peak);
  for (const a of m.apps) {
    if (a.active) heard.add(a.id);
    if (!faders.has(a.id)) {
      faders.set(a.id, fader(a.id, a.name, appIcon(a), (v) => api('POST', '/api/mixer', { id: a.id, volume: v }),
        (off) => api('POST', '/api/mixer', { id: a.id, muted: off }).catch(fail)));
    }
    faders.get(a.id).paint(a.volume, a.muted, a.peak);
    faders.get(a.id).box.classList.toggle('silent', !heard.has(a.id));
  }
  const rank = (a) => (heard.has(a.id) ? 0 : a.id === 'system' ? 1 : 2);
  const order = ['all', ...m.apps.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'cs')).map((a) => a.id)];
  const boxes = order.map((id) => faders.get(id).box), now = [...$('faders').children];
  if (boxes.length !== now.length || boxes.some((b, i) => b !== now[i])) $('faders').replaceChildren(...boxes);

  const key = JSON.stringify(m.outputs);
  if (key === outputsKey) return;
  outputsKey = key;
  $('outputs').replaceChildren(...m.outputs.map((o) => {
    // Windows names outputs "Sluchátka (2 - HyperX)": keep the product, which for monitors is the first half.
    const [, kind, maker] = /^(.*?) \((?:\d+ ?- ?)?(.*)\)$/.exec(o.name) || [, o.name, ''];
    const b = el('button', 'chip', maker && /^(reproduktor|sluch|speaker|headphone|headset|digit|realtek)/i.test(kind) ? maker : kind);
    b.title = o.name;
    b.setAttribute('aria-pressed', o.current);
    b.onclick = async () => { try { await api('POST', '/api/output', { device: o.id }); emit('refresh'); } catch (e) { fail(e); } };
    return b;
  }));
}
async function mixLoop() {
  if (S.where !== 'mixer') return;
  if (!document.hidden && $('ambient').hidden) { try { paintMixer(await api('GET', '/api/mixer')); } catch { /* the main poll reports an outage */ } }
  clearTimeout(mixTimer);
  if (S.where === 'mixer') mixTimer = setTimeout(mixLoop, 90);
}

on('go', (id) => { if (id === 'mixer') mixLoop(); });
on('wake', mixLoop);
document.addEventListener('visibilitychange', mixLoop);
