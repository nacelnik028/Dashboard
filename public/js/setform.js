// The settings form, the same on the tablet and in the editor on the PC. After a change it emits 'settings' with the old values.
import { $, el } from './dom.js';
import { S, emit, on } from './state.js';
import { api, fail, sure, toast } from './ui.js';
import { changeSettings } from './changes.js';
import { THEMES, skyColors } from './colors.js';

async function change(patch) {
  try { const before = await changeSettings(patch); emit('settings', before); } catch (e) { fail(e); }
}
function choices(box, list, key) {
  box.replaceChildren(...list.map(([v, name]) => { const b = el('button', '', name); b.value = v; b.onclick = () => change({ [key]: v }); return b; }));
}
choices($('sAmbient'), [[0, 'Nikdy'], [3, '3 min'], [5, '5 min'], [10, '10 min'], [20, '20 min'], [30, '30 min']], 'ambient');
choices($('sKeyboard'), [['auto', 'Automaticky'], ['on', 'Vždy'], ['off', 'Nikdy']], 'keyboard');
choices($('sNotify'), [['full', 'Celá'], ['name', 'Jen aplikace'], ['off', 'Vypnout']], 'notify');
$('sThemes').append(...Object.entries(THEMES).map(([id, [name, colors]]) => {
  const b = el('button', '', el('i'), el('span', '', name));
  b.value = id;
  (colors || (id === 'sky' ? skyColors() : ['#f2b13c', '#e07bd0', '#4aa8f0'])).forEach((c, i) => b.style.setProperty('--c' + (i + 1), c));
  b.onclick = () => change({ theme: id });
  return b;
}));
function paintSettings() {
  for (const [box, v] of [['sAmbient', S.settings.ambient], ['sKeyboard', S.settings.keyboard], ['sNotify', S.settings.notify], ['sThemes', S.settings.theme]]) {
    for (const b of $(box).children) b.setAttribute('aria-pressed', b.value === String(v));
  }
  $('sCityNow').hidden = !S.settings.city;
  $('sCityName').textContent = S.settings.city?.name || '';
  $('sAppsWrap').hidden = S.settings.notify === 'off' || !$('sApps').children.length;
}
// Programs that have a notification on the PC now, and those already silenced.
export async function listNoticeApps() {
  const { access, apps: list } = await api('GET', '/api/notices/apps');
  $('sNoticeOff').hidden = access;
  $('sApps').replaceChildren(...list.map((a) => {
    const b = el('button', 'chip', a.name || a.id);
    const off = S.settings.muted.some((m) => m.id === a.id);
    b.setAttribute('aria-pressed', !off);
    b.onclick = async () => { await change({ muted: off ? S.settings.muted.filter((m) => m.id !== a.id) : [...S.settings.muted, a] }); listNoticeApps().catch(fail); };
    return b;
  }));
  paintSettings();
}
$('sCityOff').onclick = () => change({ city: null });
let cityWait;
$('sCity').addEventListener('input', () => {
  clearTimeout(cityWait);
  const q = $('sCity').value.trim();
  $('sCities').hidden = true;
  if (q.length < 2) return;
  cityWait = setTimeout(async () => {
    try {
      const list = await api('GET', '/api/cities?q=' + encodeURIComponent(q));
      if ($('sCity').value.trim() !== q) return;
      $('sCities').hidden = false;
      $('sCities').replaceChildren(...list.map((c) => {
        const b = el('button', '', el('span', '', c.name), el('span', 'soft', c.area));
        b.onclick = () => { $('sCity').value = ''; $('sCities').hidden = true; change({ city: c }); };
        return b;
      }));
      if (!list.length) $('sCities').textContent = 'Takové město neznám.';
    } catch (e) { fail(e); }
  }, 450);
});

on('settings', paintSettings);

// ---------- The only device that may connect ----------
export async function showOnly() {
  const { mac, here, yours } = await api('GET', '/api/only');
  $('sOnlyNow').hidden = !mac;
  $('sOnlyMac').textContent = mac;
  $('sOnlyOff').hidden = $('sOnlyEdit').hidden = !here;
  $('sOnlyHint').textContent = here ? (mac ? 'Nikdo jiný se nepřipojí, ani s PINem. Tohle PC se dostane na panel vždycky.' : 'Napiš MAC adresu tabletu a nikdo jiný se nepřipojí, ani s PINem. Najdeš ji v nastavení panelu na tabletu.')
    : `${yours ? `Tohle zařízení má MAC adresu ${yours}. ` : ''}Omezení se mění jen na PC.`;
}
async function setOnly(mac) {
  try {
    const now = await api('PUT', '/api/only', { mac });
    $('sOnly').value = '';
    toast(now.mac ? `Připojí se už jen ${now.mac}.` : 'Připojit se zase může každé spárované zařízení.');
    await showOnly();
  } catch (e) { fail(e); }
}
$('sOnlySave').onclick = () => { if ($('sOnly').value.trim()) setOnly($('sOnly').value); else $('sOnly').focus(); };
$('sOnlyOff').onclick = () => setOnly('');
// Enter must save, not close the dialog around it.
$('sOnly').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('sOnlySave').click(); } });

// ---------- Paired devices ----------
const day = (at) => { const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000); return days < 1 ? 'dnes' : days === 1 ? 'včera' : new Date(at).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' }); };
export async function listDevices() {
  const list = await api('GET', '/api/devices');
  $('sDevices').replaceChildren(...list.map((d) => {
    const off = el('button', 'quiet danger', 'Odpojit');
    off.setAttribute('aria-label', 'Odpojit ' + d.name);
    off.onclick = async () => {
      if (!(await sure(`Odpojit ${d.name}?`, d.me ? 'Je to zařízení, které teď držíš. Vrátíš ho PINem z okna panelu na PC.' : 'Vrátit se může jen s novým PINem z okna panelu na PC.', 'Odpojit'))) return;
      try { await api('POST', '/api/devices/remove', { id: d.id }); await listDevices(); } catch (e) { fail(e); }
    };
    return el('li', '', el('span', '', el('b', '', d.name + (d.local ? ' (na tomhle PC)' : '')),
      el('small', '', d.me ? 'tohle zařízení' : `naposledy ${day(d.seen)}, spárováno ${day(d.added)}`)), off);
  }));
}
