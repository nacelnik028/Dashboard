// The panel on the tablet: starts it and keeps it up to date.
import { $, setIcon } from './dom.js';
import { S, emit, on, studio, tellEditor } from './state.js';
import { api, fail } from './ui.js';
import { loadConfig } from './changes.js';
import { listDevices, listNoticeApps, showOnly } from './setform.js';
import { go } from './home.js';
import { showPage } from './keys.js';
import { carrying } from './arrange.js';
import { startClock } from './quiet.js';
import { ticking } from './timer.js';
import { whenPaired } from './pair.js';
import { listen, lost } from './stream.js';
import { startStudio } from './studio.js';
import './player.js';
import './weather.js';
import './mixer.js';
import './outputs.js';
import './running.js';
import './follow.js';
import './perf.js';
import './remote.js';
import './discord.js';
import './notices.js';
import './keyboard.js';

for (const e of document.querySelectorAll('[data-icon]')) setIcon(e, e.dataset.icon);

// ---------- Live data ----------
// Changes made on another device show up here without a reload, and so does a new version of the panel.
const seen = {};
async function sync(s) {
  if (seen.build && seen.build !== s.build && (!S.editing || studio) && !ticking() && !document.querySelector('dialog[open]')) { location.reload(); return; }
  seen.build ??= s.build;
  if (seen.srev !== s.srev) {
    if (seen.srev) { S.settings = await api('GET', '/api/settings'); emit('settings'); }
    seen.srev = s.srev;
  }
  if (S.rev !== s.rev && !carrying()) { await loadConfig(); if (!carrying()) emit('config'); }
}

const GONE = $('offline').textContent, SILENT = 'Windows na PC panelu neodpovídají. Zvuk, hudbu a mikrofon teď neukazuje.';
function warn(text) { $('offline').hidden = !text; if (text && $('offline').textContent !== text) $('offline').textContent = text; }
let misses = 0, polling = false;
async function poll() {
  if ($('deck').hidden || document.hidden || polling) return;
  polling = true;
  try {
    const s = await api('GET', '/api/state', undefined, 8000);
    S.live = s;
    S.gone = 0;
    misses = 0;
    warn(s.silent && SILENT);
    emit('state', s);
    await sync(s);
    if (lost()) listen();
  } catch (e) {
    if (e.message !== 'pair' && ++misses >= 2) { S.gone ||= Date.now(); warn(GONE); }
  } finally { polling = false; }
}
// A poll may be under way with the old state, so ask again until this change has arrived.
async function refreshNow(page) {
  while (polling) await new Promise((done) => setTimeout(done, 30));
  await poll();
  if (Number.isInteger(page)) showPage(page, false);
}
on('refresh', poll);

// ---------- Settings ----------
$('openSettings').onclick = () => {
  const t = S.live.tablet;
  $('sTablet').hidden = !t;
  if (t) $('sTablet').textContent = `Tablet: baterie ${t.battery} %${t.charging ? ' a je v síti' : ''}.` + (t.current === null ? '' : t.current ? ' Systém tabletu je aktuální.' : ' Pro tablet je nová verze, stáhne si ji z GitHubu po zapnutí.');
  $('sCities').hidden = true;
  $('sCity').value = '';
  $('settings').showModal();
  listNoticeApps().catch(fail);
  showOnly().catch(fail);
  listDevices().catch(fail);
};
// Enter in a search field must not close the dialog.
for (const id of ['settings', 'editor']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'search') e.preventDefault(); });

// ---------- Start ----------
async function open() {
  const [settings] = await Promise.all([api('GET', '/api/settings'), loadConfig()]);
  S.settings = settings;
  $('pair').hidden = true;
  $('deck').hidden = false;
  $('offline').hidden = true;
  if (studio) S.editing = true;
  emit('settings');
  go(S.where);
  emit('config');
  if (studio) tellEditor({ ready: true });
  listen();
  await poll();
}
whenPaired(open);
if (studio) startStudio(refreshNow);

startClock();
setInterval(poll, 1000);
document.addEventListener('visibilitychange', poll);
addEventListener('contextmenu', (e) => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
(async function start() {
  try { await open(); } catch (e) {
    if (e.message === 'pair') return;
    warn(GONE);
    setTimeout(start, 2000);
  }
})();
