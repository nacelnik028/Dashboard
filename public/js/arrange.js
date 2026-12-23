// Putting the buttons in order by hand.
import { $ } from './dom.js';
import { S, emit, studio, tellEditor } from './state.js';
import { fail } from './ui.js';
import { changeConfig, moveButton } from './changes.js';
import { layoutKeys, showPage } from './keys.js';
import { editButton } from './edit.js';

export const carrying = () => !!carry;
let carry = null;
// The tile whose place in the grid is at this point. A tile that is just moving aside is drawn elsewhere for a while,
// and going by what is drawn would swap the two back again.
function keyAt(grid, x, y) {
  const r = grid.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  x += grid.offsetLeft - r.left; y += grid.offsetTop - r.top + grid.scrollTop;
  return [...grid.querySelectorAll('.key:not(.add)')].find((n) => x >= n.offsetLeft && x < n.offsetLeft + n.offsetWidth && y >= n.offsetTop && y < n.offsetTop + n.offsetHeight);
}
$('pager').addEventListener('pointerdown', (e) => {
  const k = e.target.closest('.key:not(.add)');
  if (!S.editing || !k || carry || e.button) return;
  carry = { id: e.pointerId, k, x: e.clientX, y: e.clientY, ghost: null, over: null };
  k.setPointerCapture(e.pointerId);
});
$('pager').addEventListener('pointermove', (e) => {
  if (carry?.id !== e.pointerId) return;
  const { k } = carry;
  if (!carry.ghost) {
    if (Math.hypot(e.clientX - carry.x, e.clientY - carry.y) < 8) return;
    const r = k.getBoundingClientRect(), g = k.cloneNode(true);
    g.classList.add('ghost');
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
    carry.ghost = g; carry.dx = e.clientX - r.left; carry.dy = e.clientY - r.top;
    document.body.append(g);
    k.classList.add('lifted');
  }
  carry.ghost.style.transform = `translate(${e.clientX - carry.dx}px, ${e.clientY - carry.dy}px) scale(1.06)`;
  const under = document.elementsFromPoint(e.clientX, e.clientY);
  const tab = under.find((n) => n.parentNode === $('tabs') && n.dataset.page !== undefined);
  if (tab && Number(tab.dataset.page) !== S.page) {
    if (carry.over !== tab) {
      carry.over = tab;
      clearTimeout(carry.wait);
      carry.wait = setTimeout(() => {
        if (!carry) return;
        showPage(Number(tab.dataset.page));
        const grid = $('pager').children[S.page];
        grid.insertBefore(k, grid.querySelector('.add'));
        layoutKeys();
      }, 350);
    }
    return;
  }
  clearTimeout(carry.wait);
  carry.over = null;
  const target = keyAt(k.parentNode, e.clientX, e.clientY);
  if (!target || target === k) return;
  const all = [...k.parentNode.children], before = new Map(all.map((n) => [n, n.getBoundingClientRect()]));
  target[all.indexOf(k) < all.indexOf(target) ? 'after' : 'before'](k);
  for (const [n, a] of before) {
    const b = n.getBoundingClientRect();
    if (n !== k && (a.left !== b.left || a.top !== b.top)) n.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }
});
async function dropKey(e) {
  if (carry?.id !== e.pointerId) return;
  const { k, ghost, wait } = carry, grid = k.parentNode;
  clearTimeout(wait);
  if (!ghost) {
    carry = null;
    if (e.type !== 'pointerup') return;
    S.page = Number(grid.dataset.page);
    return editButton(k.dataset.id);
  }
  ghost.remove();
  k.classList.remove('lifted');
  // Only this one button is moved, so the others stay the way another device may have just left them.
  const next = k.nextElementSibling?.dataset.id ?? null;
  carry = null;
  try {
    const before = await changeConfig((c) => moveButton(c, k.dataset.id, grid.dataset.id, next));
    if (before && studio) tellEditor({ saved: before, after: S.rev });
  } catch (err) { fail(err); }
  emit('config');
}
$('pager').addEventListener('pointerup', dropKey);
$('pager').addEventListener('pointercancel', dropKey);
