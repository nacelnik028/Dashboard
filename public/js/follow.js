// Shows the page that belongs to the program in front on the PC.
import { $ } from './dom.js';
import { S, on, studio } from './state.js';
import { showPage } from './keys.js';

// It moves only when the program changes, so a page picked by hand stays until then.
let last = null, held = false;
$('pager').addEventListener('pointerdown', () => { held = true; });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { held = false; }, true);

on('state', ({ show = null }) => {
  if (studio || show === last) return;
  // Nothing moves away under the hands. It is tried again with the next state.
  if (S.editing || held || document.querySelector('dialog[open]')) return;
  const i = S.config.pages.findIndex((p) => p.id === show);
  if (show && i < 0) return; // a page this device has not heard of yet
  last = show;
  if (i < 0 || i === S.page) return;
  // Elsewhere, for example in the mixer, the page only waits behind the Home button.
  if (S.where === 'home') showPage(i); else S.page = i;
});
