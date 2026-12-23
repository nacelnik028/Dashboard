// Performance of the PC: charts, memory, drives and the busiest programs.
import { $, el } from './dom.js';
import { S, on } from './state.js';
import { api } from './ui.js';

const num1 = (n) => n.toLocaleString('cs-CZ', { maximumFractionDigits: 1 });
const speed = (b) => (b >= 1048576 ? num1(b / 1048576) + ' MB/s' : Math.round(b / 1024) + ' kB/s');
let past = null, perfTick = 0;

function chart(max, fmt) {
  const NS = 'http://www.w3.org/2000/svg';
  const box = el('div', 'chart'), s = document.createElementNS(NS, 'svg');
  s.setAttribute('preserveAspectRatio', 'none');
  s.setAttribute('viewBox', '0 0 119 100');
  const [grid, area, line] = ['grid', 'area', 'line'].map((c) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', c); s.append(p); return p; });
  grid.setAttribute('d', 'M0 50H119M0 .5H119');
  const top = el('span', 'axis'), cursor = el('i', 'cursor'), tip = el('span', 'tip');
  cursor.hidden = tip.hidden = true;
  box.append(s, top, cursor, tip);
  let data = [], at = null;
  const mark = () => {
    const i = at === null ? -1 : Math.round(at * 119) - (120 - data.length);
    cursor.hidden = tip.hidden = !(data[i] >= 0);
    if (tip.hidden) return;
    const ago = data.length - 1 - i;
    tip.textContent = `${fmt(data[i])}, ${ago ? `před ${ago} s` : 'teď'}`;
    cursor.style.left = at * 100 + '%';
    tip.style.left = Math.max(16, Math.min(84, at * 100)) + '%';
  };
  const move = (e) => { const r = box.getBoundingClientRect(); at = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); mark(); };
  box.addEventListener('pointerdown', move);
  box.addEventListener('pointermove', move);
  for (const t of ['pointerleave', 'pointercancel']) box.addEventListener(t, () => { at = null; mark(); });
  return {
    box,
    draw(values) {
      data = values;
      const m = max || Math.max(131072, ...values) * 1.15;
      const pts = values.map((v, i) => `${120 - values.length + i} ${(100 - (Math.min(m, v ?? 0) / m) * 98).toFixed(1)}`);
      line.setAttribute('d', pts.length ? 'M' + pts.join('L') : '');
      area.setAttribute('d', pts.length ? `M${120 - values.length} 100L${pts.join('L')}L119 100Z` : '');
      top.textContent = fmt(max || m);
      mark();
    },
  };
}
const bar = () => el('div', 'bar', el('i'));
const fillBar = (b, part, hot) => { b.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, part))})`; b.classList.toggle('hot', !!hot); };
const row = (name) => { const r = { name: el('span', '', name), val: el('b'), bar: bar() }; r.box = el('div', 'meter', r.name, r.val, r.bar); return r; };

let P = null;
function buildPerf() {
  const pct = (v) => Math.round(v) + ' %';
  P = { cpu: chart(100, pct), gpu: chart(100, pct), down: chart(0, speed), up: chart(0, speed), cores: el('div', 'cores'),
    cpuNum: el('strong', 'figure'), gpuNum: el('strong', 'figure'), gpuNote: el('span', 'soft'), cpuNote: el('span', 'soft'),
    ram: row('RAM'), vram: row('Paměť grafiky'), drives: el('div', 'drives'), downNum: el('strong', ''), upNum: el('strong', ''), top: el('div', 'toplist') };
  $('p-cpu').replaceChildren(el('header', '', el('h2', '', 'Procesor'), P.cpuNote, P.cpuNum), P.cpu.box, P.cores);
  $('p-gpu').replaceChildren(el('header', '', el('h2', '', 'Grafika'), P.gpuNote, P.gpuNum), P.gpu.box);
  $('p-mem').replaceChildren(el('h2', '', 'Paměť a disky'), P.ram.box, P.vram.box, P.drives);
  $('p-net').replaceChildren(el('h2', '', 'Síť'), el('div', 'netrow', el('span', 'soft', 'Stahování'), P.downNum), P.down.box,
    el('div', 'netrow', el('span', 'soft', 'Odesílání'), P.upNum), P.up.box);
  $('p-top').replaceChildren(el('h2', '', 'Co PC nejvíc zatěžuje'), P.top);
}
async function openPerf() {
  if (!P) buildPerf();
  perfTick = 0;
  try { past = await api('GET', '/api/history'); } catch { past ??= { cpu: [], gpu: [], down: [], up: [] }; }
  paintPerf(S.live);
}
function paintPerf(s) {
  if (S.where !== 'perf' || !P || !past || !s.ram) return;
  if (perfTick) {
    for (const [k, v] of Object.entries({ cpu: s.cpu, gpu: s.gpu?.percent ?? null, down: s.net?.down ?? 0, up: s.net?.up ?? 0 })) {
      past[k].push(v);
      if (past[k].length > 120) past[k].shift();
    }
  }
  P.cpu.draw(past.cpu); P.gpu.draw(past.gpu); P.down.draw(past.down); P.up.draw(past.up);
  P.cpuNum.textContent = s.cpu + ' %';
  P.cpuNote.textContent = `${s.cores.length} vláken`;
  while (P.cores.children.length < s.cores.length) P.cores.append(el('i'));
  s.cores.forEach((c, i) => { P.cores.children[i].style.setProperty('--at', Math.max(.04, c / 100)); });
  $('p-gpu').hidden = !s.gpu;
  if (s.gpu) {
    P.gpuNum.textContent = s.gpu.percent + ' %';
    P.gpuNote.textContent = [s.gpu.name, `${s.gpu.temp} °C`, s.gpu.power && `${s.gpu.power} W`, s.gpu.fan != null && `větrák ${s.gpu.fan} %`].filter(Boolean).join(', ');
    P.vram.val.textContent = `${num1(s.gpu.used)} z ${Math.round(s.gpu.total)} GB`;
    fillBar(P.vram.bar, s.gpu.used / s.gpu.total, s.gpu.used / s.gpu.total >= .95);
  }
  P.vram.box.hidden = !s.gpu;
  P.ram.val.textContent = `${num1(s.ram.used)} z ${Math.round(s.ram.total)} GB`;
  fillBar(P.ram.bar, s.ram.percent / 100, s.ram.percent >= 90);
  P.downNum.textContent = speed(s.net?.down ?? 0);
  P.upNum.textContent = speed(s.net?.up ?? 0);
  if (perfTick % 3 === 0) loadTop();
  if (perfTick % 30 === 0) loadDrives();
  perfTick++;
}
async function loadTop() {
  try {
    const list = await api('GET', '/api/top');
    P.top.replaceChildren(...list.map((p) => {
      const b = bar();
      fillBar(b, p.cpu / 100);
      return el('div', 'meter', el('span', '', p.name), el('span', 'soft', `${num1(p.mem)} GB`), el('b', '', `${num1(p.cpu)} %`), b);
    }));
  } catch { /* keep the previous list */ }
}
async function loadDrives() {
  try {
    const list = await api('GET', '/api/drives');
    P.drives.replaceChildren(...list.map((d) => {
      const r = row(d.label ? `Disk ${d.name} ${d.label}` : `Disk ${d.name}`);
      r.val.textContent = `volno ${Math.round(d.free)} GB`;
      fillBar(r.bar, 1 - d.free / d.total, d.free / d.total < .05);
      return r.box;
    }));
  } catch { /* keep the previous list */ }
}

on('go', (id) => { if (id === 'perf') openPerf(); });
on('state', paintPerf);
