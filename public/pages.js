'use strict';
// The pages beside the home screen: sound mixer, performance, remote control and timer.

// ---------- Sound mixer ----------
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
  faders.get('all').paint(live.volume ?? 0, !!live.muted, m.peak);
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
    b.onclick = async () => { try { await api('POST', '/api/output', { device: o.id }); poll(); } catch (e) { fail(e); } };
    return b;
  }));
}
async function mixLoop() {
  if (where !== 'mixer') return;
  if (!document.hidden && $('ambient').hidden) { try { paintMixer(await api('GET', '/api/mixer')); } catch { /* the main poll reports an outage */ } }
  clearTimeout(mixTimer);
  if (where === 'mixer') mixTimer = setTimeout(mixLoop, 90);
}

// ---------- Performance ----------
const num1 = (n) => n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
const speed = (b) => (b >= 1048576 ? num1(b / 1048576) + ' MB/s' : Math.round(b / 1024) + ' kB/s');
let past = null, perfTick = 0;

function chart(max, fmt) {
  const NS = 'http://www.w3.org/2000/svg';
  const box = el('div', 'chart'), s = document.createElementNS(NS, 'svg');
  s.setAttribute('preserveAspectRatio', 'none');
  s.setAttribute('viewBox', '0 0 119 100');
  const [grid, area, line] = ['grid', 'area', 'line'].map((c) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', c); s.append(p); return p; });
  grid.setAttribute('d', 'M0 50H119M0 .5H119');
  const top = el('span', 'axis'), cursor = el('i', 'cursor'), tip = el('span', 'tip');
  cursor.hidden = tip.hidden = true;
  box.append(s, top, cursor, tip);
  let data = [], at = null;
  const mark = () => {
    const i = at === null ? -1 : Math.round(at * 119) - (120 - data.length);
    cursor.hidden = tip.hidden = !(data[i] >= 0);
    if (tip.hidden) return;
    const ago = data.length - 1 - i;
    tip.textContent = `${fmt(data[i])}, ${ago ? `před ${ago} s` : 'teď'}`;
    cursor.style.left = at * 100 + '%';
    tip.style.left = Math.max(16, Math.min(84, at * 100)) + '%';
  };
  const move = (e) => { const r = box.getBoundingClientRect(); at = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); mark(); };
  box.addEventListener('pointerdown', move);
  box.addEventListener('pointermove', move);
  for (const t of ['pointerleave', 'pointercancel']) box.addEventListener(t, () => { at = null; mark(); });
  return {
    box,
    draw(values) {
      data = values;
      const m = max || Math.max(131072, ...values) * 1.15;
      const pts = values.map((v, i) => `${120 - values.length + i} ${(100 - (Math.min(m, v ?? 0) / m) * 98).toFixed(1)}`);
      line.setAttribute('d', pts.length ? 'M' + pts.join('L') : '');
      area.setAttribute('d', pts.length ? `M${120 - values.length} 100L${pts.join('L')}L119 100Z` : '');
      top.textContent = fmt(max || m);
      mark();
    },
  };
}
const bar = () => el('div', 'bar', el('i'));
const fillBar = (b, part, hot) => { b.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, part))})`; b.classList.toggle('hot', !!hot); };
const row = (name) => { const r = { name: el('span', '', name), val: el('b'), bar: bar() }; r.box = el('div', 'meter', r.name, r.val, r.bar); return r; };

let P = null;
function buildPerf() {
  const pct = (v) => Math.round(v) + ' %';
  P = { cpu: chart(100, pct), gpu: chart(100, pct), down: chart(0, speed), up: chart(0, speed), cores: el('div', 'cores'),
    cpuNum: el('strong', 'figure'), gpuNum: el('strong', 'figure'), gpuNote: el('span', 'soft'), cpuNote: el('span', 'soft'),
    ram: row('RAM'), vram: row('Paměť grafiky'), drives: el('div', 'drives'), downNum: el('strong', ''), upNum: el('strong', ''), top: el('div', 'toplist') };
  $('p-cpu').replaceChildren(el('header', '', el('h2', '', 'Procesor'), P.cpuNote, P.cpuNum), P.cpu.box, P.cores);
  $('p-gpu').replaceChildren(el('header', '', el('h2', '', 'Grafika'), P.gpuNote, P.gpuNum), P.gpu.box);
  $('p-mem').replaceChildren(el('h2', '', 'Paměť a disky'), P.ram.box, P.vram.box, P.drives);
  $('p-net').replaceChildren(el('h2', '', 'Síť'), el('div', 'netrow', el('span', 'soft', 'Stahování'), P.downNum), P.down.box,
    el('div', 'netrow', el('span', 'soft', 'Odesílání'), P.upNum), P.up.box);
  $('p-top').replaceChildren(el('h2', '', 'Co PC nejvíc zatěžuje'), P.top);
}
async function openPerf() {
  if (!P) buildPerf();
  perfTick = 0;
  try { past = await api('GET', '/api/history'); } catch { past ??= { cpu: [], gpu: [], down: [], up: [] }; }
  paintPerf(live);
}
function paintPerf(s) {
  if (where !== 'perf' || !P || !past || !s.ram) return;
  if (perfTick) {
    for (const [k, v] of Object.entries({ cpu: s.cpu, gpu: s.gpu?.percent ?? null, down: s.net?.down ?? 0, up: s.net?.up ?? 0 })) {
      past[k].push(v);
      if (past[k].length > 120) past[k].shift();
    }
  }
  P.cpu.draw(past.cpu); P.gpu.draw(past.gpu); P.down.draw(past.down); P.up.draw(past.up);
  P.cpuNum.textContent = s.cpu + ' %';
  P.cpuNote.textContent = `${s.cores.length} vláken`;
  while (P.cores.children.length < s.cores.length) P.cores.append(el('i'));
  s.cores.forEach((c, i) => { P.cores.children[i].style.setProperty('--at', Math.max(.04, c / 100)); });
  $('p-gpu').hidden = !s.gpu;
  if (s.gpu) {
    P.gpuNum.textContent = s.gpu.percent + ' %';
    P.gpuNote.textContent = [s.gpu.name, `${s.gpu.temp} °C`, s.gpu.power && `${s.gpu.power} W`, s.gpu.fan != null && `větrák ${s.gpu.fan} %`].filter(Boolean).join(', ');
    P.vram.val.textContent = `${num1(s.gpu.used)} z ${Math.round(s.gpu.total)} GB`;
    fillBar(P.vram.bar, s.gpu.used / s.gpu.total, s.gpu.used / s.gpu.total >= .95);
  }
  P.vram.box.hidden = !s.gpu;
  P.ram.val.textContent = `${num1(s.ram.used)} z ${Math.round(s.ram.total)} GB`;
  fillBar(P.ram.bar, s.ram.percent / 100, s.ram.percent >= 90);
  P.downNum.textContent = speed(s.net?.down ?? 0);
  P.upNum.textContent = speed(s.net?.up ?? 0);
  if (perfTick % 3 === 0) loadTop();
  if (perfTick % 30 === 0) loadDrives();
  perfTick++;
}
async function loadTop() {
  try {
    const list = await api('GET', '/api/top');
    P.top.replaceChildren(...list.map((p) => {
      const b = bar();
      fillBar(b, p.cpu / 100);
      return el('div', 'meter', el('span', '', p.name), el('span', 'soft', `${num1(p.mem)} GB`), el('b', '', `${num1(p.cpu)} %`), b);
    }));
  } catch { /* keep the previous list */ }
}
async function loadDrives() {
  try {
    const list = await api('GET', '/api/drives');
    P.drives.replaceChildren(...list.map((d) => {
      const r = row(d.label ? `Disk ${d.name} ${d.label}` : `Disk ${d.name}`);
      r.val.textContent = `volno ${Math.round(d.free)} GB`;
      fillBar(r.bar, 1 - d.free / d.total, d.free / d.total < .05);
      return r.box;
    }));
  } catch { /* keep the previous list */ }
}

// ---------- Remote control ----------
const REMOTE_KEYS = [
  ['Esc', 'Esc'], ['Tab', 'Tab'], ['Win', 'Win'], ['Alt+Tab', 'Alt+Tab'],
  ['Kopírovat', 'Ctrl+C'], ['Vložit', 'Ctrl+V'], ['Vyjmout', 'Ctrl+X'], ['Zpět', 'Ctrl+Z'],
  ['Zavřít okno', 'Alt+F4'], ['Nový panel', 'Ctrl+T'], ['Zavřít panel', 'Ctrl+W'], ['Celá obrazovka', 'F11'],
  ['Smazat', 'Backspace'], ['↑', 'Up'], ['Enter', 'Enter'], ['Mezerník', 'Space'],
  ['←', 'Left'], ['↓', 'Down'], ['→', 'Right'], ['Delete', 'Delete'],
];
function initRemote() {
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

  // Movement is added up while the last piece is on its way, so nothing is lost and nothing queues.
  let sum = { dx: 0, dy: 0, wheel: 0, hwheel: 0 }, busy = false;
  const flush = async () => {
    if (busy) return;
    busy = true;
    try {
      while (Object.values(sum).some((v) => Math.abs(v) >= 1)) {
        const out = {};
        for (const k in sum) { out[k] = Math.trunc(sum[k]); sum[k] -= out[k]; }
        await api('POST', '/api/mouse', out);
      }
    } catch (e) { sum = { dx: 0, dy: 0, wheel: 0, hwheel: 0 }; fail(e); } finally { busy = false; }
  };
  const click = (button, what = 3) => api('POST', '/api/mouse', { button, what }).catch(fail);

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
    if (fingers.size > 1) { sum.wheel += (dy * 5) / fingers.size; sum.hwheel -= (dx * 5) / fingers.size; }
    else { const boost = 1.3 + Math.min(1.7, Math.hypot(dx, dy) / 14); sum.dx += dx * boost; sum.dy += dy * boost; }
    flush();
  });
  const lift = (e) => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    pad.classList.remove('held');
    if (e.type === 'pointerup' && !moved && Date.now() - began < 400) click(most > 1 ? 2 : 0);
  };
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);

  // Real press and release, so a held button drags while another finger moves the pointer.
  for (const [id, button] of [['clickL', 0], ['clickM', 1], ['clickR', 2]]) {
    const b = $(id);
    let down = false;
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); down = true; b.classList.add('held'); click(button, 1); });
    for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => { if (!down) return; down = false; b.classList.remove('held'); click(button, 2); });
    b.addEventListener('click', (e) => { if (!e.pointerType) click(button); });
  }
}

// ---------- Timer ----------
const MODES = { down: 'Odpočet', focus: 'Učení', up: 'Stopky' };
const FOCUS = 25 * 60, REST = 5 * 60;
let T = { mode: 'down', length: 600, end: 0, left: 600, begun: 0, ran: 0, rest: false, rounds: 0 };
try { T = { ...T, ...JSON.parse(localStorage.getItem('timer') || '{}') }; } catch { /* start fresh */ }
let sound = null, ringing = null;

const running = () => (T.mode === 'up' ? T.begun > 0 : T.end > 0);
const timerValue = () => (T.mode === 'up' ? T.ran + (T.begun ? (Date.now() - T.begun) / 1000 : 0) : T.end ? Math.max(0, (T.end - Date.now()) / 1000) : T.left);
const clockText = (s) => { s = Math.floor(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
const saveTimer = () => { localStorage.setItem('timer', JSON.stringify(T)); paintTimer(); };

function setMode(mode) {
  T = { ...T, mode, end: 0, begun: 0, ran: 0, rest: false, rounds: 0, length: mode === 'focus' ? FOCUS : 600, left: mode === 'focus' ? FOCUS : 600 };
  saveTimer();
}
function setLength(s) { s = Math.max(60, Math.min(6 * 3600, s)); T = { ...T, length: s, left: s, end: T.end ? Date.now() + s * 1000 : 0 }; saveTimer(); }
function toggleTimer() {
  // Sound is allowed only after a touch, so get it ready here.
  sound ??= new AudioContext();
  sound.resume();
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
function beep() {
  if (sound?.state !== 'running') return;
  [0, .18, .36].forEach((d, i) => {
    const o = sound.createOscillator(), g = sound.createGain(), t = sound.currentTime + d;
    o.frequency.value = [660, 880, 1100][i];
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.35, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    o.connect(g).connect(sound.destination); o.start(t); o.stop(t + .32);
  });
}
function ring(text) {
  wake();
  $('alarmText').textContent = text;
  $('alarm').hidden = false;
  beep();
  clearInterval(ringing);
  let n = 0;
  ringing = setInterval(() => { if (++n > 40) stopRing(); else beep(); }, 1500);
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
  $('timerPill').hidden = !on || where === 'timer';
  if (where !== 'timer') return;
  setText('timerLeft', text);
  setText('timerWhat', T.mode === 'focus' ? (T.rest ? 'Pauza' : 'Soustředění') : MODES[T.mode]);
  setText('timerNote', T.mode === 'focus' ? `hotová kola: ${T.rounds}` : T.end ? 'zazvoní v ' + new Date(T.end).toLocaleTimeString('cs-CZ', { hour: 'numeric', minute: '2-digit' }) : '');
  $('ring').style.strokeDashoffset = 100 * (T.mode === 'up' ? 1 - (v % 60) / 60 : 1 - v / T.length);
  setText('timerGo', on ? 'Pozastavit' : (T.mode === 'up' ? T.ran : T.left < T.length) ? 'Pokračovat' : 'Spustit');
  for (const b of $('timerModes').children) b.setAttribute('aria-pressed', b.dataset.mode === T.mode);
  $('presets').hidden = T.mode !== 'down';
  for (const b of $('presets').children) if (b.dataset.min) b.setAttribute('aria-pressed', b.dataset.min * 60 === T.length);
}
function initTimer() {
  $('timerModes').replaceChildren(...Object.entries(MODES).map(([m, name]) => { const b = el('button', '', name); b.dataset.mode = m; b.onclick = () => setMode(m); return b; }));
  const step = (text, by) => { const b = el('button', 'soft', text); b.onclick = () => setLength((T.end ? timerValue() : T.left) + by); return b; };
  $('presets').replaceChildren(...[1, 3, 5, 10, 15, 20, 30, 45, 60].map((m) => { const b = el('button', 'soft', `${m} min`); b.dataset.min = m; b.onclick = () => setLength(m * 60); return b; }),
    step('− 1 min', -60), step('+ 1 min', 60), step('+ 5 min', 300));
  $('timerGo').onclick = toggleTimer;
  $('timerReset').onclick = resetTimer;
  $('timerPill').onclick = () => go('timer');
  $('alarmStop').onclick = stopRing;
  setInterval(paintTimer, 250);
}
