// The camera and sharing keys, and the panel's own window for choosing what to share.
import { $, el, svg } from './dom.js';
import { S, on } from './state.js';
import { api, fail, leave, sure, toast } from './ui.js';
import { act } from './actions.js';

// The camera and sharing need one more permission, which the user gives on the PC.
export async function callKey(action) {
  if ((action === 'discordCamera' || action === 'discordShare') && !S.dc.extras) {
    if (S.dc.asking) return toast('Potvrď to na PC v okně Discordu.');
    if (await sure('Povolit kameru a sdílení?', 'Na PC vyskočí okno Discordu, kde to jednou potvrdíš.', 'Povolit')) api('POST', '/api/discord/authorize', {}).catch(fail);
    return;
  }
  if (action === 'discordShare' && !S.dc.sharing) return openShare();
  // One tap too many right after the start must not switch the sharing off.
  if (action === 'discordShare' && Date.now() - sharedAt < 3000) return;
  act(action);
}
let sharedAt = 0, starting = false;
function shareNote(text) { $('shareNote').textContent = text; $('shareNote').hidden = !text; }
async function openShare() {
  if (document.querySelector('dialog[open]')) return;
  const box = $('share'), list = $('shareList');
  starting = false;
  list.replaceChildren();
  $('shareByHand').hidden = true;
  shareNote('Načítám, co jde sdílet…');
  box.showModal();
  let r;
  try { r = await api('POST', '/api/discord/pick', {}); } catch (e) {
    // Discord looks different than the panel knows. The choice can still be made by hand on the PC.
    if (!e.data?.lost || !box.open) { box.close(); return fail(e); }
    $('shareByHand').hidden = false;
    return shareNote(e.message);
  }
  if (!box.open || !r.offer) return;
  shareNote('');
  list.replaceChildren(...r.offer.map((o) => {
    const look = el('span', 'look', svg(o.screen ? 'desktop' : 'window')), b = el('button', 'thing', look, el('span', 'name', o.name));
    const img = new Image();
    img.alt = '';
    img.onload = () => look.replaceChildren(img);
    img.src = `/api/discord/pick/look?id=${o.id}&t=${Date.now()}`;
    b.type = 'button';
    b.onclick = () => startShare(o, b);
    return b;
  }));
}
async function startShare(o, b) {
  if (starting) return;
  starting = true;
  $('share').classList.add('busy');
  b.classList.add('chosen');
  shareNote('Spouštím sdílení…');
  try {
    await api('POST', '/api/discord/pick/choose', { id: o.id });
    // The window stays for a moment, so that another tap does not land on what is under it.
    shareNote('Sdílíš.');
    await new Promise((r) => setTimeout(r, 1200));
  } catch (e) { fail(e); }
  starting = false;
  $('share').close();
}
leave.share = () => { if (!starting) $('share').close(); };
$('share').addEventListener('cancel', (e) => { if (starting) e.preventDefault(); });
$('share').addEventListener('close', () => {
  $('share').classList.remove('busy');
  $('shareList').replaceChildren();
  api('POST', '/api/discord/pick/close', {}).catch(() => {});
});
$('shareByHand').onclick = async () => {
  try { await api('POST', '/api/discord/pick/show', {}); $('share').close(); toast('Na PC je otevřený Discord, vyber to tam.'); } catch (e) { fail(e); }
};
on('discord', () => {
  if (!S.dc.sharing) sharedAt = 0; else sharedAt ||= Date.now();
  // Chosen on the PC meanwhile.
  if (S.dc.sharing && $('share').open && !starting) { $('share').close(); toast('Sdílíš.'); }
});
