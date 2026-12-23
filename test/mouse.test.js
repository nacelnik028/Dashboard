'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMouse } = require('../lib/mouse.js');
const { wait } = require('./lib/panel.js');

const pc = () => { const sent = []; return { sent, ask: async (cmd, m) => { sent.push(m); return true; }, clicks: () => sent.filter((m) => m.what).map((m) => `${m.button}:${m.what}`).join(' ') }; };

test('tablet zmizel uprostřed tažení: PC tlačítko pustí samo', async () => {
  const p = pc(), mouse = createMouse(p.ask, 60);
  await mouse.act({ button: 0, what: 1 }, 'tablet');
  await wait(30);
  assert.equal(p.clicks(), '0:1');
  await wait(80);
  assert.equal(p.clicks(), '0:1 0:2');
  // The release that comes late must not let go of what the user holds on the real mouse.
  await mouse.act({ button: 0, what: 2, dx: 5 }, 'tablet');
  assert.equal(p.clicks(), '0:1 0:2');
  assert.equal(p.sent.at(-1).dx, 5);
});

test('dokud se tablet hlásí, tlačítko drží; cizí zařízení ho nepodrží', async () => {
  const p = pc(), mouse = createMouse(p.ask, 60);
  await mouse.act({ button: 2, what: 1 }, 'a');
  for (let i = 0; i < 5; i++) { await wait(25); await mouse.act({ holding: [2] }, 'a'); }
  assert.equal(p.clicks(), '2:1');
  for (let i = 0; i < 4; i++) { await wait(25); await mouse.act({ holding: [2] }, 'b'); }
  assert.equal(p.clicks(), '2:1 2:2');
});

test('odpojené zařízení a vypnutí panelu pustí, co drželo', async () => {
  const p = pc(), mouse = createMouse(p.ask, 1000);
  await mouse.act({ button: 0, what: 1 }, 'a');
  await mouse.act({ button: 1, what: 1 }, 'b');
  await mouse.releaseAll('a');
  assert.equal(p.clicks(), '0:1 1:1 0:2');
  await mouse.releaseAll();
  assert.equal(p.clicks(), '0:1 1:1 0:2 1:2');
});

test('panel posílá stisk, pohyb a puštění po jednom a ve správném pořadí', async () => {
  const { createPointer } = await import('../public/js/pointer.js');
  const sent = [];
  let now = 0, most = 0;
  const p = createPointer(async (m) => { most = Math.max(most, ++now); await wait(5); sent.push(m); now--; }, assert.fail, 20);
  p.down(0);
  for (let i = 0; i < 10; i++) p.move({ dx: 1.5, dy: 0 });
  p.up(0);
  p.click(2);
  await wait(80);
  assert.equal(most, 1);
  assert.deepEqual(sent.map((m) => (m.what ? `${m.button}:${m.what}` : m.dx)), ['0:1', 15, '0:2', '2:3']);
  p.down(1);
  await wait(90);
  assert.ok(sent.slice(5).length >= 2 && sent.slice(5).every((m) => m.holding.includes(1)), 'při držení se hlásí');
  p.up(1);
  await wait(30);
  const n = sent.length;
  await wait(60);
  assert.equal(sent.length, n, 'po puštění je ticho');
});

test('výpadek uprostřed: fronta se zahodí, nic se nepřehraje pozdě', async () => {
  const { createPointer } = await import('../public/js/pointer.js');
  const sent = [], errors = [];
  let broken = true;
  const p = createPointer(async (m) => { if (broken) throw new Error('síť'); sent.push(m); }, (e) => errors.push(e.message), 1000);
  p.click(0);
  p.move({ dx: 300 });
  await wait(20);
  broken = false;
  p.move({ dx: 3 });
  await wait(20);
  assert.equal(errors.length, 1);
  assert.deepEqual(sent.map((m) => m.dx), [3]);
});
