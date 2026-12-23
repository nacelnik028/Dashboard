// On-screen keyboard for a tablet that has none of its own.
import { $, el } from './dom.js';
import { S } from './state.js';

const OSK_ROWS = {
  letters: [
    ['ě', 'š', 'č', 'ř', 'ž', 'ý', 'á', 'í', 'é', 'ú', 'ů'],
    ['q', 'w', 'e', 'r', 't', 'z', 'u', 'i', 'o', 'p'],
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'ť', 'ď', 'ň'],
    ['{shift}', 'y', 'x', 'c', 'v', 'b', 'n', 'm', 'ó', '{back}'],
    ['{more}', ',', '{space}', '.', '{enter}'],
  ],
  more: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['@', '#', '%', '&', '*', '+', '-', '=', '_', '|'],
    ['/', '\\', '(', ')', '[', ']', '{', '}', '<', '>'],
    ['"', "'", ':', ';', '!', '?', '~', '$', '€', '{back}'],
    ['{more}', ',', '{space}', '.', '{enter}'],
  ],
};
const OSK_NAMES = { shift: '⇧', back: '⌫', space: 'mezera', enter: 'Hotovo' };
let oskLayer = 'letters', oskShift = false, oskField = null, lastPointer = '';

addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
const oskWanted = () => {
  const mode = S.settings?.keyboard || 'auto';
  if (mode !== 'auto') return mode === 'on';
  return lastPointer === 'touch' && /X11|Linux x86/.test(navigator.userAgent);
};
const typable = (f) => f?.matches?.('input:not([type=radio]):not([type=file]):not(#pin), textarea');

function oskPress(k) {
  const f = oskField;
  if (!f) return;
  if (k === '{shift}') { oskShift = !oskShift; return drawOsk(); }
  if (k === '{more}') { oskLayer = oskLayer === 'more' ? 'letters' : 'more'; return drawOsk(); }
  if (k === '{enter}') {
    if (f.tagName === 'TEXTAREA') oskInsert('\n');
    else if (f.id === 'typeText') f.form.requestSubmit();
    else f.blur();
    return;
  }
  if (k === '{back}') {
    const [a, b] = [f.selectionStart, f.selectionEnd];
    if (b === 0) return;
    f.setRangeText('', a === b ? a - 1 : a, b, 'end');
    return f.dispatchEvent(new Event('input', { bubbles: true }));
  }
  oskInsert(k === '{space}' ? ' ' : oskShift ? k.toLocaleUpperCase('cs') : k);
  if (oskShift) { oskShift = false; drawOsk(); }
}
function oskInsert(text) {
  const f = oskField;
  if (f.maxLength > 0 && f.value.length - (f.selectionEnd - f.selectionStart) + text.length > f.maxLength) return;
  f.setRangeText(text, f.selectionStart, f.selectionEnd, 'end');
  f.dispatchEvent(new Event('input', { bubbles: true }));
}
function drawOsk() {
  $('osk').replaceChildren(...OSK_ROWS[oskLayer].map((row) => el('div', 'oskrow', ...row.map((k) => {
    const name = k.length > 1 ? k.slice(1, -1) : '';
    const b = el('button', name ? 'k-' + name : '', name === 'more' ? (oskLayer === 'more' ? 'abc' : '123') : OSK_NAMES[name] || (oskShift ? k.toLocaleUpperCase('cs') : k));
    b.tabIndex = -1;
    if (name === 'shift') b.setAttribute('aria-pressed', oskShift);
    let again;
    const stop = () => { clearTimeout(again); clearInterval(again); };
    b.onpointerdown = (e) => {
      e.preventDefault(); // keeps the caret in the field
      oskPress(k);
      if (name === 'back') again = setTimeout(() => { again = setInterval(() => oskPress(k), 60); }, 400);
    };
    b.onpointerup = b.onpointerleave = b.onpointercancel = stop;
    b.onmousedown = (e) => e.preventDefault();
    return b;
  }))));
}
function hideOsk() {
  oskField = null;
  $('osk').hidden = true;
  document.body.classList.remove('typing');
}
document.addEventListener('focusin', (e) => {
  if (!typable(e.target) || !oskWanted()) return hideOsk();
  oskField = e.target;
  oskLayer = e.target.inputMode === 'numeric' ? 'more' : 'letters';
  oskShift = false;
  // An open dialog makes everything outside it unreachable, so the keyboard moves in.
  (e.target.closest('dialog') || document.body).append($('osk'));
  drawOsk();
  $('osk').hidden = false;
  document.body.classList.add('typing');
  setTimeout(() => oskField?.scrollIntoView({ block: 'nearest' }), 50);
});
document.addEventListener('focusout', () => setTimeout(() => { if (!typable(document.activeElement)) hideOsk(); }, 50));
