// Programs that are open on the PC: a dot on their buttons, and what else can be done with them after holding the button.
import { $, el } from './dom.js';
import { S, emit, on, studio } from './state.js';
import { api, fail, toast } from './ui.js';
import { findButton } from './changes.js';
import { isGame } from './tile.js';

const HOLD = 500, SLIP = 10;
const runs = (id) => !!S.live.running?.includes(id);

function paint() {
  for (const k of $('pager').querySelectorAll('.key[data-id]')) {
    const dot = k.querySelector('.runs');
    if (runs(k.dataset.id) === !!dot) continue;
    if (dot) { dot.remove(); continue; }
    const d = el('i', 'runs');
    d.setAttribute('role', 'img');
    d.setAttribute('aria-label', 'běží');
    k.append(d);
  }
}
on('state', paint);
on('config', paint);

// ---------- Holding ----------
let hold = null, held = false, chosen = null;
const drop = () => { clearTimeout(hold?.timer); hold = null; };
$('pager').addEventListener('pointerdown', (e) => {
  drop();
  held = false;
  const k = e.target.closest('.key[data-id]');
  if (!k || S.editing || studio || e.button || !e.isPrimary || !runs(k.dataset.id)) return;
  hold = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { drop(); held = true; open(findButton(k.dataset.id)); }, HOLD) };
});
$('pager').addEventListener('pointermove', (e) => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > SLIP) drop(); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, drop, true);
// Letting go after holding is not a tap.
$('pager').addEventListener('click', (e) => { if (held) { held = false; e.stopPropagation(); } }, true);

function open(b) {
  if (!b || document.querySelector('dialog[open]')) return;
  chosen = b;
  $('appName').textContent = b.label;
  $('appNew').hidden = isGame(b);
  $('appClose').textContent = isGame(b) ? 'Zavřít hru' : 'Zavřít aplikaci';
  $('appMenu').showModal();
}
async function tell(how) {
  const b = chosen;
  $('appMenu').close();
  try { await api('POST', '/api/press', { id: b.id, how }); emit('refresh'); } catch (e) { return fail(e); }
  if (how === 'close') setTimeout(() => { if (runs(b.id)) toast(`${b.label} je pořád otevřená. Možná se na PC na něco ptá.`); }, 5000);
}
$('appNew').onclick = () => tell('new');
$('appClose').onclick = () => tell('close');
