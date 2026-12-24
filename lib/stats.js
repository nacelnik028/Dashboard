'use strict';
// What the PC is doing right now: load, network, sound and music.
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const readline = require('node:readline');

function imageType(d) {
  if (d[0] === 0x89 && d[1] === 0x50) return 'image/png';
  if (d.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (d.toString('latin1', 0, 2) === 'BM') return 'image/bmp';
  return 'image/jpeg';
}

// `silence` is how long the last answer from Windows may still pass for the present.
function createStats(ask, { graphics = true, silence = 10000 } = {}) {
  const state = { cpu: 0, cores: [], ram: null, gpu: null, net: null, volume: null, muted: false, mic: null, media: null, outputs: [], silent: false };
  const past = { cpu: [], gpu: [], down: [], up: [] };
  let art = null, lastCpu = null, lastNet = null, busy = null, gpu = null, closing = false, heardAt = Date.now();
  const timers = [];

  function remember() {
    for (const [k, v] of Object.entries({ cpu: state.cpu, gpu: state.gpu?.percent ?? null, down: state.net?.down ?? 0, up: state.net?.up ?? 0 })) {
      past[k].push(v);
      if (past[k].length > 120) past[k].shift();
    }
  }

  function sampleCpu() {
    const cores = os.cpus().map((c) => ({ idle: c.times.idle, total: Object.values(c.times).reduce((a, b) => a + b, 0) }));
    const load = (now, old) => (now.total > old.total ? Math.round(100 * (1 - (now.idle - old.idle) / (now.total - old.total))) : 0);
    const sum = cores.reduce((a, c) => ({ idle: a.idle + c.idle, total: a.total + c.total }), { idle: 0, total: 0 });
    if (lastCpu && sum.total > lastCpu.all.total) {
      state.cpu = load(sum, lastCpu.all);
      state.cores = cores.map((c, i) => load(c, lastCpu.cores[i] || c));
    }
    lastCpu = { all: sum, cores };
    const all = os.totalmem(), used = all - os.freemem();
    state.ram = { percent: Math.round(100 * used / all), used: used / 2 ** 30, total: all / 2 ** 30 };
  }

  function watchGpu() {
    gpu = spawn('nvidia-smi', ['--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw,fan.speed,name',
      '--format=csv,noheader,nounits', '-l', '2'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    gpu.on('error', () => { state.gpu = null; });
    readline.createInterface({ input: gpu.stdout }).on('line', (line) => {
      const parts = line.split(','), [load, temp, used, total, power, fan] = parts.map(Number);
      if (!Number.isFinite(load)) return;
      state.gpu = { percent: load, temp: Math.round(temp), used: used / 1024, total: total / 1024,
        power: Number.isFinite(power) ? Math.round(power) : null, fan: Number.isFinite(fan) ? fan : null,
        name: parts.slice(6).join(',').trim().replace(/^NVIDIA (GeForce )?/, '') };
    });
    gpu.on('close', (code) => { state.gpu = null; if (!closing && code !== null) setTimeout(watchGpu, 10000); });
  }

  function sampleNet(raw) {
    const [rx, tx] = JSON.parse(raw), at = Date.now();
    // Counters start again when an adapter changes; skip that one sample.
    if (lastNet && at - lastNet.at > 200) {
      const s = (at - lastNet.at) / 1000;
      state.net = rx < lastNet.rx || tx < lastNet.tx ? { down: 0, up: 0 } : { down: (rx - lastNet.rx) / s, up: (tx - lastNet.tx) / s };
    } else if (lastNet) return;
    lastNet = { rx, tx, at };
  }

  // A microphone shown as muted long after anybody checked would be worse than none.
  function forgetOld() {
    if (Date.now() - heardAt > silence) Object.assign(state, { silent: true, volume: null, muted: false, mic: null, media: null, net: null, outputs: [] });
  }

  function refresh() {
    busy ??= ask('state').then((s) => {
      state.volume = s.volume < 0 ? null : s.volume;
      state.muted = s.muted === 1;
      state.mic = s.mic < 0 ? null : s.mic === 1 ? 'muted' : 'live';
      state.outputs = s.outputs ? JSON.parse(s.outputs) : [];
      sampleNet(s.net);
      if (s.media) {
        const { art: b64, key, ...m } = s.media;
        if (b64) { const data = Buffer.from(b64, 'base64'); art = { key, type: imageType(data), data }; }
        m.art = art?.key === key ? crypto.createHash('sha1').update(art.data).digest('hex').slice(0, 12) : null;
        state.media = m;
      } else state.media = null;
      heardAt = Date.now();
      state.silent = false;
    }).catch(() => {}).finally(() => { busy = null; });
    return busy;
  }

  return {
    state,
    past,
    // A reading that is already on its way may have started before the change, so another one follows it.
    async look() { await busy; await refresh(); },
    art: () => art,
    async start() {
      sampleCpu();
      if (graphics) watchGpu();
      await refresh();
      timers.push(setInterval(sampleCpu, 1000), setInterval(refresh, 1000), setInterval(forgetOld, 1000), setInterval(remember, 1000));
    },
    stop() { closing = true; timers.forEach(clearInterval); gpu?.kill(); },
  };
}

module.exports = { createStats, imageType };
