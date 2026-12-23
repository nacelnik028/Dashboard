// What a button is called and how it looks.
import { el, svg } from './dom.js';
import { pictureColors, plateColor } from './colors.js';

export const ACTION_NAMES = {
  playpause: 'Přehrát / pozastavit', next: 'Další skladba', prev: 'Předchozí skladba', mute: 'Ztlumit zvuk', volup: 'Hlasitěji', voldown: 'Tišeji',
  mic: 'Ztlumit mikrofon', discordMute: 'Discord: ztlumit se', discordDeaf: 'Discord: vypnout zvuk', discordLeave: 'Discord: odejít z hovoru',
  discordCamera: 'Discord: kamera', discordShare: 'Discord: sdílení',
  snip: 'Výstřižek obrazovky', screenshot: 'Uložit snímek obrazovky', record: 'Nahrávat hru', desktop: 'Zobrazit plochu', taskview: 'Přehled oken',
  taskmgr: 'Správce úloh', lock: 'Zamknout PC', screenoff: 'Zhasnout monitory', sleep: 'Uspat PC', restart: 'Restartovat PC', shutdown: 'Vypnout PC',
};
export const ACTION_ICONS = { playpause: 'play', mute: 'speakerOff', discordMute: 'micOff', discordDeaf: 'phonesOff', discordLeave: 'leave', discordCamera: 'camera', discordShare: 'share' };
export const KINDS = { app: 'Aplikace', url: 'Web', action: 'Funkce', keys: 'Zkratka', text: 'Text', series: 'Série', voice: 'Hovor', sound: 'Zvuk' };
export const COLORS = ['', '#ff7d5c', '#f2b13c', '#8fd06a', '#3fc1a5', '#4aa8f0', '#8f8cf5', '#e07bd0', '#f0566f', '#8a939c'];
export const EMOJIS = ['🎮', '🎧', '🎵', '🎬', '📺', '💬', '📁', '📝', '📚', '🧮', '💻', '🌐', '🔥', '⭐', '❤️', '🚀', '⚡', '🏠', '🌙', '☕', '🎯', '🏆', '🔒', '🧹'];
export const PAGES = { home: ['Domů', 'home'], mixer: ['Zvuk', 'sliders'], perf: ['Výkon', 'pulse'], discord: ['Discord', 'discord'], remote: ['Ovládání', 'pointer'], timer: ['Časovač', 'timer'] };

export const isGame = (b) => b.type === 'app' && /^steam:\/\/rungameid\/\d+$/.test(b.appId || '');
function keyFace(b) {
  if (b.emoji) return el('span', 'glyph emoji', b.emoji);
  if (b.type === 'keys') return el('span', 'glyph combo', b.keys);
  const name = b.type === 'action' ? ACTION_ICONS[b.action] || b.action : { voice: 'voice', text: 'text', series: 'series', sound: 'horn' }[b.type] || 'web';
  return el('span', 'glyph', svg(name));
}
// The pictures a button can show, best first: its own one, the game's cover from Steam, the program's icon.
function pictures(b) {
  const list = [];
  if (b.image) list.push(['/api/image?id=' + b.image, b.look !== 'icon']);
  else if (b.emoji) return list;
  else if (isGame(b) && b.look !== 'icon') list.push(['/api/cover?app=' + encodeURIComponent(b.appId), true]);
  if (b.type === 'sound' && b.emojiId) list.push(['/api/emoji?id=' + b.emojiId, false]);
  if (b.type === 'app' && b.appId) list.push(['/api/icon?v=2&app=' + encodeURIComponent(b.appId), false]);
  return list;
}
// Fills a tile with the button's looks; the colour comes from its icon unless the user picked one.
export function dress(k, b) {
  const name = el('span', 'name', b.label);
  k.style.removeProperty('--tint');
  k.style.removeProperty('--flat');
  k.classList.remove('cover', 'flat');
  if (b.color) k.style.setProperty('--tint', b.color);
  const [first, ...rest] = pictures(b);
  if (!first) return k.replaceChildren(keyFace(b), name);
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  const show = ([src, full]) => {
    img.onload = () => {
      if (full || b.color) return;
      const flat = plateColor(img), c = pictureColors(img)[0];
      if (flat) { k.style.setProperty('--flat', flat); k.classList.add('flat'); } else if (c) k.style.setProperty('--tint', c);
    };
    img.onerror = () => {
      k.classList.remove('cover');
      if (rest.length) show(rest.shift()); else img.replaceWith(keyFace({ type: b.type === 'sound' ? 'sound' : 'url' }));
    };
    k.classList.toggle('cover', full);
    img.style.objectPosition = full ? `50% ${b.focus ?? 35}%` : '';
    img.src = src;
  };
  k.replaceChildren(img, name);
  show(first);
}
