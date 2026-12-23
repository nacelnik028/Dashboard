// The first connection: PIN from the window on the PC.
import { $, el } from './dom.js';
import { on } from './state.js';
import { api, sure } from './ui.js';
import { hangUp } from './stream.js';

let done = () => {};
export const whenPaired = (fn) => { done = fn; };

on('pair', () => {
  hangUp();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  $('deck').hidden = $('offline').hidden = true;
  $('pair').hidden = false;
  $('pin').focus();
});
function pinChanged() {
  // A pasted PIN may carry spaces; maxlength would cut a digit off before they could be removed.
  const clean = $('pin').value.replace(/\D/g, '').slice(0, 6);
  if (clean !== $('pin').value) $('pin').value = clean;
}
$('pin').addEventListener('input', pinChanged);
// On-screen digits: a tablet without a keyboard still has to enter the PIN.
for (const d of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '←']) {
  const b = el(d ? 'button' : 'span', '', d);
  if (d === '←') b.setAttribute('aria-label', 'Smazat číslici');
  if (d) b.onclick = () => { const p = $('pin'); p.value = d === '←' ? p.value.slice(0, -1) : p.value + d; pinChanged(); };
  $('pad').append(b);
}

async function pair(replace) {
  const pin = $('pin').value.trim();
  try { await api('POST', '/api/pair', { pin, replace }); } catch (e) {
    // All places are taken. Which device has to go is up to the user.
    const old = e.data?.full;
    if (!old || replace) throw e;
    const when = new Date(old.seen).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long' });
    if (await sure('Odpojit jiné zařízení?', `Víc zařízení už spárovat nejde. Nejdéle nepoužité je ${old.name}${old.local ? ' na samotném PC' : ''}, naposledy ${when}.`, 'Odpojit ho')) return pair(old.id);
    return false;
  }
  return true;
}
$('pair').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  $('pairError').textContent = '';
  try { if (await pair()) { $('pin').value = ''; await done(); } } catch (e) { $('pairError').textContent = e instanceof TypeError ? 'PC neodpovídá.' : e.message; $('pin').select(); }
});
