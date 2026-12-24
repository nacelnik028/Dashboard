// The form that edits one button, the same on the tablet and in the editor on the PC. After each change it emits 'draft'.
import { $, el, svg } from './dom.js';
import { S, emit } from './state.js';
import { api, fail, slider } from './ui.js';
import { findButton } from './changes.js';
import { ACTION_ICONS, ACTION_NAMES, COLORS, EMOJIS, KINDS, dress, isGame } from './tile.js';
import { loadGuilds, loadSounds, soundFace, soundSources, sounds } from './discord-data.js';

export const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
let apps = null, draft = null;
export const formState = () => JSON.stringify(draft);

$('fTypes').append(...Object.entries(KINDS).map(([v, n]) => {
  const i = el('input'); i.type = 'radio'; i.name = 'type'; i.value = v;
  return el('label', '', i, el('span', '', n));
}));
$('fColors').append(...COLORS.map((c) => {
  const b = el('button', c ? '' : 'auto', c ? '' : 'Auto');
  b.dataset.color = c;
  if (c) { b.style.setProperty('--swatch', c); b.setAttribute('aria-label', 'Barva ' + c); }
  b.onclick = () => { draft.color = c; touchDraft(); };
  return b;
}));
$('fEmojis').append(...['', ...EMOJIS].map((m) => {
  const b = el('button', m ? '' : 'auto', m || 'Bez');
  b.dataset.emoji = m;
  b.onclick = () => { draft.emoji = m; if (m) draft.image = ''; touchDraft(); };
  return b;
}));
$('fKeyChips').append(...['Ctrl', 'Shift', 'Alt', 'Win', 'Enter', 'Esc', 'Tab', 'F5', 'F11'].map((k) => {
  const b = el('button', 'chip', k);
  b.onclick = () => { const f = $('fKeys'); f.value = f.value.trim() ? f.value.replace(/\+?\s*$/, '+') + k : k; draft.keys = f.value; touchDraft(); };
  return b;
}));
$('fActions').append(...Object.entries(ACTION_NAMES).map(([a, name]) => {
  const b = el('button', '', svg(ACTION_ICONS[a] || a), el('span', '', name));
  b.dataset.action = a;
  b.setAttribute('role', 'option');
  b.onclick = () => { autoName(ACTION_NAMES[draft.action], name); draft.action = a; touchDraft(); };
  return b;
}));
$('fLooks').append(...[['', 'Přes celé tlačítko'], ['icon', 'Jako ikona']].map(([v, name]) => {
  const b = el('button', '', name);
  b.value = v;
  b.onclick = () => { draft.look = v; touchDraft(); };
  return b;
}));
const focusSlider = slider($('fFocus'), { onInput: (v) => { draft.focus = v; const i = $('preview').querySelector('img'); if (i) i.style.objectPosition = `50% ${v}%`; emit('draft'); } });

// Fills the name in unless the user has written their own.
function autoName(old, name) {
  const f = $('fLabel');
  if (!f.value.trim() || f.value === (old || '').slice(0, 30)) f.value = draft.label = name.slice(0, 30);
}
function touchDraft() { paintDraft(); emit('draft'); }
function paintDraft() {
  dress($('preview'), { ...draft, label: draft.label || 'Název' });
  $('preview').classList.toggle('call', draft.type === 'voice');
  for (const b of $('fColors').children) b.setAttribute('aria-pressed', b.dataset.color === (draft.color || ''));
  for (const b of $('fEmojis').children) b.setAttribute('aria-pressed', b.dataset.emoji === (draft.emoji || ''));
  for (const b of $('fActions').children) b.setAttribute('aria-selected', b.dataset.action === draft.action);
  for (const b of $('fLooks').children) b.setAttribute('aria-pressed', b.value === (draft.look || ''));
  $('fImageOff').hidden = !draft.image;
  $('fLook').hidden = !draft.image && (!isGame(draft) || !!draft.emoji);
  $('fFocusRow').hidden = draft.look === 'icon';
  if (!focusSlider.held) focusSlider.set(draft.focus ?? 35);
  $('fSteps').replaceChildren(...draft.steps.map((s, i) => {
    const b = el('button', 'chip', s.wait ? `počkat ${s.wait} s` : findButton(s.button)?.label || 'smazané tlačítko', el('span', 'x', '×'));
    b.setAttribute('aria-label', 'Odebrat krok ' + b.firstChild.textContent);
    b.onclick = () => { draft.steps.splice(i, 1); touchDraft(); };
    return el('li', '', b);
  }));
}
export function showType() {
  draft.type = document.querySelector('[name=type]:checked').value;
  for (const e of document.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== draft.type;
  if (draft.type === 'app') listApps();
  if (draft.type === 'voice') showVoiceFields(draft);
  if (draft.type === 'sound') showSoundFields();
  if (draft.type === 'series') {
    const all = S.config.pages.flatMap((p) => p.buttons).filter((b) => b.type !== 'series' && b.id !== draft.id);
    const add = (step) => () => { if (draft.steps.length < 12) { draft.steps.push(step); touchDraft(); } };
    const pause = el('button', '', svg('timer'), el('span', '', 'Počkat 2 s'));
    pause.onclick = add({ wait: 2 });
    $('fSources').replaceChildren(pause, ...all.map((b) => { const e = el('button', '', svg('add'), el('span', '', b.label)); e.onclick = add({ button: b.id }); return e; }));
  }
  paintDraft();
}
$('fTypes').addEventListener('change', () => { showType(); emit('draft'); });
$('fLabel').addEventListener('input', () => { draft.label = $('fLabel').value; const n = $('preview').querySelector('.name'); if (n) n.textContent = draft.label || 'Název'; emit('draft'); });
$('fKeys').addEventListener('input', () => { draft.keys = $('fKeys').value; touchDraft(); });
for (const [id, key] of [['fUrl', 'url'], ['fText', 'text']]) $(id).addEventListener('input', () => { draft[key] = $(id).value; emit('draft'); });

async function listApps() {
  if (!apps) {
    $('appList').textContent = 'Načítám aplikace…';
    try { apps = await api('GET', '/api/apps'); } catch { $('appList').textContent = 'Aplikace se nepodařilo načíst.'; return; }
  }
  const q = plain($('fSearch').value.trim());
  const hits = apps.filter((a) => plain(a.name).includes(q));
  $('appList').replaceChildren(...hits.map((a) => {
    const o = el('button', '', a.name);
    o.setAttribute('role', 'option');
    o.setAttribute('aria-selected', a.id === draft.appId);
    o.onclick = () => {
      autoName(apps.find((x) => x.id === draft.appId)?.name, a.name);
      draft.appId = a.id;
      for (const s of $('appList').children) s.setAttribute('aria-selected', s === o);
      touchDraft();
    };
    return o;
  }));
  if (!hits.length) $('appList').textContent = 'Nic takového na PC není.';
  const on = $('appList').querySelector('[aria-selected=true]');
  if (on) $('appList').scrollTop = on.offsetTop - $('appList').offsetTop - $('appList').clientHeight / 2;
}
$('fSearch').addEventListener('input', listApps);

async function fillChannels(select, guild, chosen) {
  select.replaceChildren();
  if (!guild) return;
  const list = await api('GET', '/api/discord/channels?guild=' + guild);
  select.append(...list.map((c) => new Option(c.name, c.id, false, c.id === chosen)));
  Object.assign(draft, { guild, channel: select.value });
}
async function showVoiceFields(b) {
  let guilds = null;
  try { guilds = await loadGuilds(); } catch { /* Discord is not linked */ }
  const ready = !!guilds;
  $('fVoiceOff').hidden = ready;
  $('fVoice').hidden = !ready;
  if (!ready) return;
  const g = $('fGuild');
  g.replaceChildren(...guilds.map((x) => new Option(x.name, x.id, false, x.id === b.guild)));
  await fillChannels($('fChannel'), g.value, b.channel).catch(fail);
}
$('fGuild').onchange = () => fillChannels($('fChannel'), $('fGuild').value).then(() => emit('draft')).catch(fail);
$('fChannel').onchange = () => { draft.channel = $('fChannel').value; emit('draft'); };

// ---------- Soundboard ----------
async function showSoundFields() {
  let ready = true;
  try { await loadSounds(); } catch { ready = false; }
  $('fSoundOff').hidden = ready;
  $('fSound').hidden = !ready;
  if (!ready) return;
  const from = $('fSoundFrom'), sources = soundSources();
  from.replaceChildren(...sources.map(([id, name]) => new Option(name, id, false, id === draft.from)));
  listSounds();
}
function listSounds() {
  $('fSounds').replaceChildren(...sounds.filter((s) => s.from === $('fSoundFrom').value).map((s) => {
    const b = el('button', '', soundFace(s), el('span', '', s.name));
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', s.id === draft.sound);
    b.onclick = () => {
      const old = sounds.find((x) => x.id === draft.sound);
      autoName(old?.name, s.name);
      // The sound brings its own emoji, unless the user has picked another one.
      if (!draft.emoji || draft.emoji === old?.emoji) draft.emoji = draft.image ? '' : s.emoji;
      Object.assign(draft, { sound: s.id, from: s.from, emojiId: s.emojiId });
      for (const x of $('fSounds').children) x.setAttribute('aria-selected', x === b);
      touchDraft();
    };
    return b;
  }));
}
$('fSoundFrom').onchange = listSounds;

// Big photos would only slow the tablet down, so they are made smaller before they are sent.
$('fImage').addEventListener('change', async () => {
  const file = $('fImage').files[0];
  $('fImage').value = '';
  if (!file) return;
  try {
    const pic = await createImageBitmap(file).catch(() => { throw new Error('Tenhle soubor nejde otevřít jako obrázek.'); });
    const scale = Math.min(1, 640 / Math.max(pic.width, pic.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(pic.width * scale)); c.height = Math.max(1, Math.round(pic.height * scale));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(pic, 0, 0, c.width, c.height);
    const blob = await new Promise((done) => c.toBlob(done, 'image/webp', .9));
    const res = await fetch('/api/image', { method: 'POST', headers: { 'X-Deck': '1' }, body: blob });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    draft.image = data.id;
    draft.emoji = '';
    // A picture with see-through parts is a logo, everything else looks best across the whole tile.
    draft.look = seeThrough(g, c) ? 'icon' : '';
    touchDraft();
  } catch (e) { fail(e); }
});
function seeThrough(g, c) {
  const at = (x, y) => g.getImageData(x, y, 1, 1).data[3];
  return [[0, 0], [c.width - 1, 0], [0, c.height - 1], [c.width - 1, c.height - 1]].filter(([x, y]) => at(x, y) < 40).length > 1;
}
$('fImageOff').onclick = () => { draft.image = ''; draft.look = ''; touchDraft(); };

export function startForm(b) {
  draft = { type: 'app', label: '', appId: '', url: '', keys: '', action: 'playpause', text: '', steps: [], sound: '', from: '', emojiId: '', color: '', emoji: '', image: '', look: '', ...structuredClone(b || {}) };
  $('fLabel').value = draft.label;
  $('fUrl').value = draft.url;
  $('fKeys').value = draft.keys;
  $('fText').value = draft.text;
  $('fSearch').value = '';
  document.querySelector(`[name=type][value=${draft.type}]`).checked = true;
}
// The button as the form describes it; what is missing comes back as an error for the user.
export function readForm() {
  const { type, id, color, emoji, image, look, focus } = draft;
  const b = { label: $('fLabel').value, type, color, emoji, image, look, ...(id ? { id } : {}), ...(focus === undefined ? {} : { focus }) };
  if (type === 'app') {
    if (!draft.appId) throw new Error('Vyber aplikaci ze seznamu.');
    b.appId = draft.appId;
  }
  if (type === 'url') { const u = $('fUrl').value.trim(); b.url = /^[a-z]+:\/\//i.test(u) || !u ? u : 'https://' + u; }
  if (type === 'keys') b.keys = $('fKeys').value;
  if (type === 'text') b.text = $('fText').value;
  if (type === 'series') b.steps = draft.steps;
  if (type === 'voice') {
    b.guild = $('fGuild').value;
    b.channel = $('fChannel').value;
    b.label ||= $('fChannel').selectedOptions[0]?.text.slice(0, 30) || '';
  }
  if (type === 'sound') {
    if (!draft.sound) throw new Error('Vyber zvuk ze seznamu.');
    Object.assign(b, { sound: draft.sound, from: draft.from, emojiId: draft.emojiId });
  }
  if (type === 'action') { b.action = draft.action; b.label ||= ACTION_NAMES[b.action].slice(0, 30); }
  return b;
}
