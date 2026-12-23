'use strict';
// Tablet deck: serves the touch panel and performs its button presses on this PC.
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('./lib/app.js');
const { createHelper } = require('./lib/helper.js');
const { addresses } = require('./lib/net.js');
const { keepPrivate } = require('./lib/private.js');

const PORT = Number(process.env.DECK_PORT) || 8420;
const HOST = process.env.DECK_HOST || '0.0.0.0';
const DATA = process.env.DECK_DATA || path.join(__dirname, 'data');
const made = fs.mkdirSync(DATA, { recursive: true });
// A folder from elsewhere that was there before may be shared on purpose, so its rights stay as they are.
if (made || !process.env.DECK_DATA) {
  try { keepPrivate(DATA); } catch (e) { console.error(`Složku ${DATA} se nepodařilo zamknout před ostatními účty na PC: ${e.message}`); }
}

const app = createApp({
  data: DATA,
  helper: createHelper(),
  onPin: (pin) => console.log(`  Odpojil jsi zařízení, platí nový PIN:  ${pin}\n`),
});

let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  await app.stop();
  process.exit(code);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => shutdown());

app.front.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} už používá jiný program. Neběží panel už v jiném okně?` : e.message);
  shutdown(1);
});

console.log('Spouštím panel...');
app.start().then(() => app.front.listen(PORT, HOST, () => {
  console.log('\n  Na tabletu otevři v prohlížeči:\n');
  for (const a of HOST === '0.0.0.0' ? addresses() : [HOST]) console.log(`     https://${a}:${PORT}`);
  console.log(`\n  PIN pro první připojení:  ${app.devices.pin()}`);
  console.log(`  Otisk tohohle PC:         ${app.identity.code}\n`);
  if (app.only.get()) console.log(`  Připojí se jen zařízení s MAC:  ${app.only.get()}\n`);
  console.log(`  Úpravy panelu na tomhle PC:  http://localhost:${PORT}/editor\n`);
  console.log('  Tohle okno nech otevřené, dokud panel používáš.\n');
})).catch((e) => { console.error('Panel se nepodařilo spustit:', e.message); shutdown(1); });
