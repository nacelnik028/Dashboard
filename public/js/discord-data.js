// Lists from Discord that more parts of the panel need: servers and sounds of the soundboard.
import { el, svg } from './dom.js';
import { api } from './ui.js';

let guilds = null;
export const loadGuilds = async () => (guilds ??= await api('GET', '/api/discord/guilds'));
export const forgetGuilds = () => { guilds = null; };

export let sounds = null;
export async function loadSounds() { return (sounds = await api('GET', '/api/discord/sounds')); }
// Servers that have some sounds; the ones that come with Discord are last.
export function soundSources() {
  const all = new Map(sounds.map((s) => [s.from, s.guild]));
  return [...all].sort((a, b) => (a[0] === '0') - (b[0] === '0') || a[1].localeCompare(b[1], 'cs'));
}
export function soundFace(s) {
  if (!s.emojiId) return s.emoji ? el('span', 'emo', s.emoji) : svg('horn');
  const img = new Image();
  img.alt = '';
  img.loading = 'lazy';
  img.onerror = () => img.replaceWith(svg('horn'));
  img.src = '/api/emoji?id=' + s.emojiId;
  return img;
}
