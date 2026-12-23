'use strict';
// Shared helpers: icons, requests, sliders and colours taken from pictures.
const $ = (id) => document.getElementById(id);

const ICONS = {
  home: '<path d="M4 11.5 12 4.5l8 7V19a1.5 1.5 0 0 1-1.5 1.5h-4V15h-5v5.5h-4A1.5 1.5 0 0 1 4 19z"/>',
  sliders: '<path d="M6 4v6M6 14v6M12 4v2.5M12 10.5V20M18 4v8.5M18 16.5V20"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="8.5" r="2"/><circle cx="18" cy="14.5" r="2"/>',
  pulse: '<path d="M3 12.5h4l2.5-7 4.5 13 2.5-6H21"/>',
  pointer: '<path d="M5.5 4.5 19 10.2l-5.7 2-2.2 5.8z"/><path d="m13.5 13.5 5 5"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 3h5"/>',
  moon: '<path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  pencil: '<path d="M4.5 19.5 5.5 15 16 4.5l3.5 3.5L9 18.5z"/>',
  note: '<path d="M9 17.5V5.5l10-2v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>',
  send: '<path d="M20 5v5a3 3 0 0 1-3 3H5M9 9l-4 4 4 4"/>',
  prev: '<path fill="currentColor" d="M18.5 6 10 12l8.5 6z"/><path d="M6 6v12"/>',
  next: '<path fill="currentColor" d="m5.5 6 8.5 6-8.5 6z"/><path d="M18 6v12"/>',
  play: '<path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/>',
  pause: '<path stroke-width="3.4" d="M8.5 6.5v11M15.5 6.5v11"/>',
  speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  speakerOff: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  micOff: '<path d="M9 9v2a3 3 0 0 0 5 2.2M15 10.5V6a3 3 0 0 0-5.7-1.3M5.5 11.5A6.5 6.5 0 0 0 16.3 16.4M18.5 11.5a6.5 6.5 0 0 1-.4 2.2M12 18v3M4 4l16 16"/>',
  snip: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M9 12h6M12 9v6"/>',
  screenshot: '<rect x="3.5" y="6.5" width="17" height="13" rx="2.5"/><circle cx="12" cy="13" r="3.2"/><path d="m8.5 6.5 1.5-2h4l1.5 2"/>',
  record: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>',
  taskview: '<rect x="3.5" y="5" width="11" height="8.5" rx="1.5"/><path d="M17.5 8.5h1.5A1.5 1.5 0 0 1 20.5 10v7.5A1.5 1.5 0 0 1 19 19h-8.5A1.5 1.5 0 0 1 9 17.5V16.5"/>',
  desktop: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20"/>',
  window: '<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18M6 6.8h.01M8.5 6.8h.01"/>',
  screenoff: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20M9.5 8l5 5M14.5 8l-5 5"/>',
  taskmgr: '<path d="M3 13h4l2.5-7 4 12 2.5-5H21"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  sleep: '<path d="M20 14.2A8.2 8.2 0 1 1 9.8 4a6.6 6.6 0 0 0 10.2 10.2z"/>',
  restart: '<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3.5v4h-4"/>',
  shutdown: '<path d="M12 3.5V12M7 6.7a7.5 7.5 0 1 0 10 0"/>',
  volup: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 12h6M18.5 9v6"/>',
  voldown: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 12h6"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  text: '<path d="M5 6.5V5h14v1.5M12 5v14M9.5 19h5"/>',
  series: '<rect x="3.5" y="4" width="10" height="4.5" rx="1.5"/><rect x="3.5" y="15.5" width="10" height="4.5" rx="1.5"/><path d="M13.5 6.2h4a3 3 0 0 1 3 3v5.6a3 3 0 0 1-3 3h-2.5M16.8 15.5 14.5 17.8l2.3 2.3"/>',
  phones: '<path d="M4 15v-2.5a8 8 0 0 1 16 0V15"/><rect x="3.5" y="14" width="4" height="6" rx="1.5"/><rect x="16.5" y="14" width="4" height="6" rx="1.5"/>',
  phonesOff: '<path d="M4 15v-2.5a8 8 0 0 1 2-5.3M9 5.1A8 8 0 0 1 20 12.5V15M4 4l16 16"/><rect x="3.5" y="14" width="4" height="6" rx="1.5"/><path d="M16.5 16.5v2a1.5 1.5 0 0 0 1.5 1.5"/>',
  leave: '<path d="M3 14.5c-.6-1.2-.4-2.8.8-3.7 4.7-3.7 11.7-3.7 16.4 0 1.2.9 1.4 2.5.8 3.7l-.6 1c-.3.5-.9.7-1.4.5l-2.7-1a1.2 1.2 0 0 1-.8-1.1v-1.7a11 11 0 0 0-7 0v1.7c0 .5-.3.9-.8 1.1l-2.7 1c-.5.2-1.1 0-1.4-.5z"/>',
  voice: '<path d="M5 10v4M9 6.5v11M13 9v6M17 4.5v15M21 10v4"/>',
  discord: '<path d="M8.5 6.5C6.8 6.8 5.3 7.5 5.3 7.5 3.5 10.5 3 14 3.2 17c1.5 1.2 3 1.8 4.5 2l1.2-2M15.5 6.5c1.7.3 3.2 1 3.2 1 1.8 3 2.3 6.5 2.1 9.5-1.5 1.2-3 1.8-4.5 2l-1.2-2M7.5 16.5c3 1.3 6 1.3 9 0M8.5 6.5c2.3-.5 4.7-.5 7 0"/><circle cx="9.2" cy="12.7" r="1.1" fill="currentColor"/><circle cx="14.8" cy="12.7" r="1.1" fill="currentColor"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  camera: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="m15.5 11 5.5-3.2v8.4L15.5 13"/>',
  share: '<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16.5V20M12 13.5v-6M9.3 10 12 7.3l2.7 2.7"/>',
  horn: '<path d="M4 9.8v4.4h3l9 4.3v-13L7 9.8zM8 14.7V19h3v-2.9M19.5 9.5a4 4 0 0 1 0 5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.8a2.2 2.2 0 0 0 4 0"/>',
  tiles: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  undo: '<path d="M8.5 5 4.5 9l4 4M5 9h9a5 5 0 0 1 0 10h-4"/>',
  tablet: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M11 16.5h2"/>',
  grip: '<path stroke-width="2.6" d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v6M13.5 10.5v6"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6A2 2 0 0 0 13.5 4H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1"/>',
  cloud: '<path d="M7 18.5a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17.2 9.7 4.4 4.4 0 0 1 17 18.5z"/>',
  sunCloud: '<path d="M8.5 19.5a3.5 3.5 0 0 1-.3-7 4.8 4.8 0 0 1 9.2-.6 3.8 3.8 0 0 1-.2 7.6z"/><path d="M5.2 10.5a3.7 3.7 0 0 1 6-3.9M8.5 2.5v1M3.2 4.7l.8.8M1.8 9.5h1M13.8 4.7l-.8.8"/>',
  moonCloud: '<path d="M8.5 19.5a3.5 3.5 0 0 1-.3-7 4.8 4.8 0 0 1 9.2-.6 3.8 3.8 0 0 1-.2 7.6z"/><path d="M5 10.5A4.5 4.5 0 0 1 9 3a3.8 3.8 0 0 0 3.5 4"/>',
  rain: '<path d="M7 14.5a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17.2 5.7 4.4 4.4 0 0 1 17 14.5zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3"/>',
  snow: '<path d="M7 14.5a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17.2 5.7 4.4 4.4 0 0 1 17 14.5z"/><path stroke-width="2.6" d="M8 18h.01M12 20.5h.01M16 18h.01"/>',
  storm: '<path d="M7 14.5a4 4 0 0 1-.4-8A5.5 5.5 0 0 1 17.2 5.7 4.4 4.4 0 0 1 17 14.5M13 11.5l-3 4.5h4l-3 5"/>',
  fog: '<path d="M7 12.5a4 4 0 0 1 .2-7A5.3 5.3 0 0 1 17 6.5a3.5 3.5 0 0 1 1.5 6M4 16h16M6.5 19.5h11"/>',
};

const svg = (name) => {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild;
};
function setIcon(el, name) {
  if (el.dataset.now === name) return;
  el.dataset.now = name;
  el.replaceChildren(svg(name));
}
function el(tag, cls, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  if (tag === 'button') e.type = 'button';
  return e;
}
const setText = (id, text) => { const e = $(id); if (e.textContent !== text) e.textContent = text; };

// ---------- Requests ----------
async function api(method, url, body) {
  const res = await fetch(url, {
    method, headers: { 'X-Deck': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.error === 'pair') { showPair(); throw new Error('pair'); }
  if (!res.ok) throw new Error(data.error || 'Nepovedlo se.');
  return data;
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500);
}
const fail = (e) => { if (e.message !== 'pair') toast(e instanceof TypeError || e.name === 'TimeoutError' ? 'PC neodpovídá.' : e.message); };

// Sends only the newest value while the previous one is still on its way.
function pump(send) {
  let next = null, busy = false;
  const push = async (v) => {
    next = v;
    if (busy) return;
    busy = true;
    try { while (next !== null) { const x = next; next = null; await send(x); } }
    catch (e) { next = null; fail(e); } finally { busy = false; push.last = Date.now(); }
  };
  push.last = 0;
  push.quiet = () => !busy && Date.now() - push.last > 1200;
  return push;
}

function sure(title, text, yes) {
  $('sureTitle').textContent = title;
  $('sureText').textContent = text;
  $('sureYes').textContent = yes;
  const d = $('sure');
  d.returnValue = 'no';
  d.showModal();
  return new Promise((done) => d.addEventListener('close', () => done(d.returnValue === 'yes'), { once: true }));
}

// ---------- Leaving a dialog ----------
// A tap beside a dialog closes it. A dialog with something to save puts its own way of leaving here.
const leave = {};
for (const d of document.querySelectorAll('dialog')) {
  // The tap has to start beside it too: selecting text may end there, and so may the tap that opened the dialog.
  let beside = false;
  d.addEventListener('pointerdown', (e) => {
    const r = d.getBoundingClientRect();
    beside = e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
  });
  d.addEventListener('click', (e) => {
    if (!beside || e.target !== d) return;
    beside = false;
    if (leave[d.id]) leave[d.id](); else d.close();
  });
}

// ---------- Slider ----------
// Dragging moves the value from where it was, so a careless touch never jumps to full volume. A tap still sets it.
function slider(box, { max = 100, step = 1, vertical = false, onInput, onDone, text = (v) => v + ' %' }) {
  const fill = el('i');
  box.prepend(fill);
  box.setAttribute('role', 'slider');
  box.tabIndex = 0;
  box.setAttribute('aria-valuemin', 0);
  if (vertical) box.setAttribute('aria-orientation', 'vertical');
  let value = 0, drag = null;
  const self = {
    get value() { return value; },
    get held() { return !!drag; },
    set(v) {
      value = v;
      box.setAttribute('aria-valuemax', max);
      box.setAttribute('aria-valuenow', Math.round(v));
      box.setAttribute('aria-valuetext', text(v));
      box.style.setProperty('--at', max ? Math.max(0, Math.min(1, v / max)) : 0);
      box.classList.toggle('nearly', v < max * .08);
    },
    max(m) { max = m; },
  };
  const user = (v) => {
    v = Math.max(0, Math.min(max, Math.round(v / step) * step));
    if (v === value) return;
    self.set(v);
    onInput?.(v);
  };
  const along = (e) => {
    const r = box.getBoundingClientRect();
    return vertical ? (r.bottom - e.clientY) / r.height : (e.clientX - r.left) / r.width;
  };
  box.addEventListener('pointerdown', (e) => {
    if (drag || e.button || box.getAttribute('aria-disabled') === 'true') return;
    box.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, from: along(e), value, moved: false };
    box.classList.add('held');
  });
  box.addEventListener('pointermove', (e) => {
    if (drag?.id !== e.pointerId) return;
    const d = along(e) - drag.from;
    if (!drag.moved && Math.abs(d) * (vertical ? box.clientHeight : box.clientWidth) < 5) return;
    drag.moved = true;
    user(drag.value + d * max);
  });
  const end = (e) => {
    if (drag?.id !== e.pointerId) return;
    const tap = !drag.moved && e.type === 'pointerup';
    drag = null;
    box.classList.remove('held');
    if (tap) user(along(e) * max);
    onDone?.(value);
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (!by) return;
    e.preventDefault();
    user(value + by * Math.max(step, max / 50));
    onDone?.(value);
  });
  self.set(0);
  return self;
}

// ---------- Colours from pictures ----------
function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
// Up to three leading colours, strongest first. An empty list means the picture is grey.
function pictureColors(img) {
  try {
    const n = 32, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data;
    const bins = Array.from({ length: 12 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const chroma = (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2])) / 255;
      if (chroma < 0.12) continue;
      const bin = bins[Math.floor(toHsl(d[i], d[i + 1], d[i + 2])[0] / 30) % 12], w = chroma ** 1.5;
      bin.w += w; bin.r += d[i] * w; bin.g += d[i + 1] * w; bin.b += d[i + 2] * w;
    }
    return bins.filter((b) => b.w > 4).sort((a, b) => b.w - a.w).slice(0, 3)
      .map((b) => `rgb(${Math.round(b.r / b.w)} ${Math.round(b.g / b.w)} ${Math.round(b.b / b.w)})`);
  } catch { return []; }
}

// Square icons are a logo on a plain plate. Gives the plate's colour, or null when the edge is see-through or patterned.
function plateColor(img) {
  try {
    const n = 48, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, n, n);
    const d = g.getImageData(0, 0, n, n).data, at = (x, y) => d.slice((y * n + x) * 4, (y * n + x) * 4 + 4), a = 5, b = n - 6;
    const ring = [];
    for (let i = a; i <= b; i++) ring.push(at(i, a), at(i, b), at(a, i), at(b, i));
    if (ring.some((p) => p[3] < 250)) return null;
    const mid = [0, 1, 2].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
    if (ring.some((p) => Math.abs(p[0] - mid[0]) + Math.abs(p[1] - mid[1]) + Math.abs(p[2] - mid[2]) > 36)) return null;
    return `rgb(${mid.map(Math.round).join(' ')})`;
  } catch { return null; }
}
