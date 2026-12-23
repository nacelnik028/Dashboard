// The panel as a live preview inside the editor on the PC.
import { $ } from './dom.js';
import { S, tellEditor } from './state.js';
import { onTiles, showPage } from './keys.js';

export function startStudio(refresh) {
  document.body.classList.add('studio');
  let besideTiles = false;
  addEventListener('pointerdown', (e) => { besideTiles = !onTiles(e); }, true);
  // Only the tiles, their tabs and the pairing form react here; a card tells the editor which one it is.
  for (const t of ['pointerdown', 'pointerup', 'click', 'keydown', 'focusin']) {
    addEventListener(t, (e) => {
      const at = e.target;
      if (at.closest?.('#pair, #banners') || (at.closest?.('#pager, #tabs') && (t !== 'click' || !besideTiles || onTiles(e)))) return;
      e.stopImmediatePropagation();
      if (t === 'focusin') return at.blur?.();
      if (t !== 'keydown') e.preventDefault();
      if (t !== 'click') return;
      const card = at.closest?.('[data-widget]'), nav = at.closest?.('[data-go]');
      if (card) tellEditor({ pick: 'widget', id: card.dataset.widget }); else if (nav) tellEditor({ pick: 'rail', id: nav.dataset.go }); else if (at.closest?.('#openSettings')) tellEditor({ pick: 'settings' }); else tellEditor({ pick: 'nothing' });
    }, true);
  }
  let chosen = null;
  const mark = () => { for (const k of document.querySelectorAll('#pager .key')) k.classList.toggle('chosen', !!chosen && k.dataset.id === chosen); };
  new MutationObserver(mark).observe($('pager'), { childList: true });
  addEventListener('message', (e) => {
    if (e.origin !== location.origin || e.source !== parent) return;
    if ('chosen' in e.data) { chosen = e.data.chosen; mark(); }
    if (Number.isInteger(e.data.page) && S.config) showPage(Math.min(e.data.page, S.config.pages.length - 1), false);
    if (e.data.refresh) refresh(e.data.page);
  });
}
