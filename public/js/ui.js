// Requests to the PC, messages, questions and sliders.
import { $, el } from './dom.js';
import { emit } from './state.js';

// An error carries its status and whatever the PC sent with it, so a change that came too late can be done again.
export async function api(method, url, body, patience = 60000) {
  const res = await fetch(url, {
    method, headers: { 'X-Deck': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(patience),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.error === 'pair') { emit('pair'); throw new Error('pair'); }
  // Another device is the only one allowed now. The PC has a page that says so.
  if (data.blocked) location.reload();
  if (!res.ok) throw Object.assign(new Error(data.error || 'Nepovedlo se.'), { status: res.status, data });
  return data;
}

let toastTimer;
// `back` puts a button into the message that takes the change back.
export function toast(text, back) {
  const box = $('toast');
  box.replaceChildren(el('span', '', text));
  if (back) {
    const b = el('button', '', 'Vrátit');
    b.onclick = () => { box.hidden = true; back(); };
    box.append(b);
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, back ? 10000 : 3500);
}
export const fail = (e) => { if (e.message !== 'pair') toast(e instanceof TypeError || e.name === 'TimeoutError' ? 'PC neodpovídá.' : e.message); };

// Sends only the newest value while the previous one is still on its way.
export function pump(send) {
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

export function sure(title, text, yes) {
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
export const leave = {};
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
export function slider(box, { max = 100, step = 1, vertical = false, onInput, onDone, text = (v) => v + ' %' }) {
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
