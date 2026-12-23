// Weather on the home screen and its own window.
import { $, el, setIcon, setText, svg } from './dom.js';
import { S, on } from './state.js';
import { api } from './ui.js';

const SKIES = [[0, 'jasno', 'sun', 'moon'], [1, 'skoro jasno', 'sunCloud', 'moonCloud'], [2, 'polojasno', 'sunCloud', 'moonCloud'], [3, 'zataženo', 'cloud'], [48, 'mlha', 'fog'],
  [57, 'mrholení', 'rain'], [67, 'déšť', 'rain'], [77, 'sněžení', 'snow'], [82, 'přeháňky', 'rain'], [86, 'sněhové přeháňky', 'snow'], [99, 'bouřka', 'storm']];
const sky = (code, day = true) => { const s = SKIES.find((x) => code <= x[0]) || SKIES[3]; return { text: s[1], icon: day ? s[2] : s[3] || s[2] }; };
let forecast = null;
async function loadWeather() {
  try { forecast = S.settings?.city ? await api('GET', '/api/weather') : null; } catch { /* keep the last one */ }
  $('weather').hidden = !forecast;
  paintHours();
  if (!forecast) return;
  const s = sky(forecast.code, forecast.day);
  setIcon($('wIcon'), s.icon);
  setText('wTemp', forecast.temp + '°');
  setText('wText', s.text);
}
// The next few hours as a card on the home screen.
function paintHours() {
  $('nextHours').hidden = !forecast;
  if (forecast) $('nextHours').replaceChildren(...forecast.hours.filter((_, i) => i % 3 === 0).slice(0, 5).map((h, i) => el('span', '', el('small', '', i ? h.time : 'teď'), svg(sky(h.code, h.day).icon), el('b', '', h.temp + '°'))));
}
$('weather').onclick = $('nextHours').onclick = () => {
  const f = forecast, s = sky(f.code, f.day);
  $('fcCity').textContent = f.city;
  $('fcNow').textContent = `Teď ${f.temp} °C a ${s.text}, pocitově ${f.feels} °C, vítr ${f.wind} km/h. Slunce ${f.sunrise} až ${f.sunset}.`;
  $('fcHours').replaceChildren(...f.hours.filter((_, i) => i % 2 === 0).map((h) => el('div', '', el('span', 'soft', h.time), svg(sky(h.code, h.day).icon), el('b', '', h.temp + '°'), el('small', '', h.rain >= 10 ? h.rain + ' %' : ''))));
  const lo = Math.min(...f.days.map((d) => d.min)), hi = Math.max(...f.days.map((d) => d.max)), span = hi - lo || 1;
  $('fcDays').replaceChildren(...f.days.map((d, i) => {
    const range = el('i');
    range.style.left = (100 * (d.min - lo)) / span + '%';
    range.style.right = (100 * (hi - d.max)) / span + '%';
    const name = i ? new Date(d.date + 'T12:00').toLocaleDateString('cs-CZ', { weekday: 'long' }) : 'dnes';
    return el('div', '', el('span', '', name), svg(sky(d.code).icon), el('span', 'soft', d.min + '°'), el('div', 'range', range), el('b', '', d.max + '°'));
  }));
  $('forecast').showModal();
};

setInterval(loadWeather, 10 * 60000);
on('settings', loadWeather);
on('config', paintHours);
