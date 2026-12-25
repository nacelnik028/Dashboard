'use strict';
// Puts the panel together. Everything that touches Windows comes in through `helper`, so tests can bring their own.
const os = require('node:os');
const path = require('node:path');
const { createDiscord } = require('./discord.js');
const { createConfig } = require('./config.js');
const { createSettings } = require('./settings.js');
const { createDevices, KEEP } = require('./devices.js');
const { createOnly, refusedPage } = require('./only.js');
const { createIdentity } = require('./cert.js');
const { createPictures } = require('./pictures.js');
const { createStats } = require('./stats.js');
const { createNotices } = require('./notices.js');
const { createWeather } = require('./weather.js');
const { createTablets } = require('./tablet.js');
const { createButtons } = require('./buttons.js');
const { createWindows } = require('./windows.js');
const { createProject } = require('./project.js');
const { createGit } = require('./git.js');
const { createMouse } = require('./mouse.js');
const { createShare } = require('./share.js');
const { createFiles, createFront, send, readBody } = require('./http.js');
const { plainAddress, isLoopback, isLocalNetwork, isHomeName, addresses } = require('./net.js');
const { writeJson } = require('./store.js');
const { atMost } = require('./util.js');

const ROOT = path.join(__dirname, '..');
const FRIENDLY = {
  'no-mic': 'PC nemá žádný mikrofon.', 'no-speaker': 'PC nemá žádný zvukový výstup.',
  'discord-hidden': 'Okno Discordu na PC je zavřené nebo schované. Otevři ho a zkus to znovu.',
  'discord-off': 'Discord na PC neběží nebo ještě není propojený.', 'discord-timeout': 'Discord neodpověděl včas.',
  'app-missing': 'Tahle aplikace už na PC není.', 'helper-timeout': 'PC neodpovědělo včas.', 'helper-stopped': 'Zkus to za chvilku znovu.',
  'no-media': 'Teď nic nehraje.', 'no-seek': 'Tenhle přehrávač přetáčení neumí.', 'output-failed': 'Výstup se nepodařilo přepnout.',
  'not-running': 'Tahle aplikace už neběží.', 'front-failed': 'Windows přepnutí na tohle okno nepovolily.', 'close-failed': 'Windows tuhle aplikaci zavřít nepovolily.',
  'no-picture': 'Bez obrázku.', 'too-large': 'Tenhle soubor je moc velký.', 'type-blocked': 'Windows psaní do tohohle okna nepovolily.',
};
const INVALID = 'Neplatný požadavek.';

// `isThisPC` tells which addresses belong to the PC itself; tests change it to look like a tablet.
function createApp({ data, helper, discord: makeDiscord = createDiscord, onPin, shareTimes, patience, silence, graphics, limits, isThisPC = isLoopback, macOf, log = console.log,
  vscode = path.join(process.env.APPDATA || '', 'Code') }) {
  const file = (name) => path.join(data, name);
  const { ask } = helper;
  const streams = new Set();
  const event = (d, name) => `event: ${name}\ndata: ${JSON.stringify(d)}\n\n`;
  // A tablet that dropped out without a word reads nothing, and all this would pile up here.
  const push = (s, text) => { if (s.writableLength > 1e6) s.destroy(); else s.write(text); };
  const tell = (d, name) => { for (const s of streams) push(s, event(d, name)); };

  const files = createFiles(path.join(ROOT, 'public'));
  const config = createConfig(file('config.json'), log);
  const settings = createSettings(file('settings.json'), log);
  const devices = createDevices(file('pairing.json'), { onPin, onGone: (id) => disconnect(id) });
  const only = createOnly(file('only.json'), { macOf, log, isThisPC: (a) => isThisPC(a) || addresses().includes(a) });
  const names = () => ({ dns: ['localhost', os.hostname()], ips: ['127.0.0.1', ...addresses()] });
  const identity = createIdentity(data, names);
  const pictures = createPictures({ ask, folder: file('images') });
  const stats = createStats(ask, { graphics, silence });
  const weather = createWeather();
  const tablets = createTablets(path.join(ROOT, 'dashboard-os', 'setup.sh'));
  const discord = makeDiscord({ file: file('discord.json'), onChange: (d) => tell(d, 'discord') });
  const notices = createNotices({ ask, settings: settings.get, onChange: (d) => tell(d, 'notices') });
  const windows = createWindows({ ask, pictures, config });
  const git = createGit({ project: createProject({ windows, vscode }) });
  const buttons = createButtons({ ask, discord, pictures, config, windows });
  const mouse = createMouse(ask, patience);
  const share = createShare({ ask, discord, times: shareTimes, onLost(controls) {
    writeJson(file('discord-okno.json'), { at: new Date().toISOString(), controls });
    log(`V okně Discordu jsem nenašel sdílení. Co v něm je, popisuje ${file('discord-okno.json')}, názvy se opravují v lib/discord-ui.json.`);
  } });

  // Screens other than this PC that have the panel open right now.
  const screens = () => new Set([...streams].map((s) => s.from).filter((a) => !isLoopback(a) && !addresses().includes(a))).size;
  const disconnect = (id) => { mouse.releaseAll(id); for (const s of streams) if (s.device === id) s.end(); };
  const checkStreams = () => Promise.all([...streams].map(async (s) => { if (!(await only.allows(s.by))) s.end(); }));

  const parts = { ask, config, settings, devices, only, checkStreams, pictures, stats, weather, tablets, discord, notices, buttons, windows, git, mouse, share, screens, build: files.build };
  const routes = { ...require('./routes/pc.js')(parts), ...require('./routes/panel.js')(parts), ...require('./routes/discord.js')(parts),
    'GET /api/events': (c) => {
      c.res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      Object.assign(c.res, { from: c.from, by: c.req.socket, device: c.device.id });
      c.res.write(event(discord.snapshot(), 'discord'));
      c.res.write(event({ ...notices.view(), fresh: [] }, 'notices'));
      streams.add(c.res);
      windows.check();
      c.res.on('close', () => { streams.delete(c.res); if (![...streams].some((s) => s.device === c.device.id)) mouse.releaseAll(c.device.id); });
    },
  };

  // ---------- Who is asking ----------
  // The key to the panel travels only over an encrypted connection. The PC itself may do without: nobody can listen there.
  const cookieName = (secure) => (secure ? '__Host-deck' : 'deck');
  const cookie = (token, secure) => `${cookieName(secure)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${KEEP / 1000}${secure ? '; Secure' : ''}`;
  function tokenOf(req, secure) {
    return new RegExp(`(?:^|;\\s*)${cookieName(secure)}=([a-f0-9]{64})`).exec(req.headers.cookie || '')?.[1] || '';
  }

  function toEncrypted(req, res, url) {
    const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : `${plainAddress({ remoteAddress: req.socket.localAddress })}:${req.socket.localPort}`;
    if (req.method === 'GET' && !url.pathname.startsWith('/api/')) return send(res, 302, {}, { Location: `https://${host}${url.pathname}${url.search}` });
    // A panel opened before this version reads the state all the time: a new build makes it load again, and that brings it here.
    if (url.pathname === '/api/state') return send(res, 200, { build: 'sifrovane' });
    return send(res, 403, { error: 'Spojení je teď šifrované. Načti stránku znovu.' });
  }

  async function handle(req, res) {
    const from = plainAddress(req.socket), secure = !!req.socket.encrypted;
    if (!isLocalNetwork(from)) return send(res, 403, { error: 'Jen z domácí sítě.' });
    const url = new URL(req.url, 'http://deck');
    if (!(await only.allows(req.socket))) {
      if (url.pathname.startsWith('/api/')) return send(res, 403, { error: 'Tohle zařízení panel nepouští.', blocked: true });
      return send(res, 403, refusedPage(await only.mac(req.socket)), { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
    }
    if (!secure) {
      if (!isThisPC(from)) return toEncrypted(req, res, url);
      // Another website could point its own name at this PC and ask as if it was the panel.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host || '')) return send(res, 403, { error: INVALID });
    } else if (!isHomeName(req.headers.host)) return send(res, 403, { error: 'Panel se otevírá jen adresou z domácí sítě.' });
    const route = `${req.method} ${url.pathname}`;

    if (req.method === 'GET' && files.has(url.pathname)) return files.send(res, url.pathname);
    if (route === 'GET /panel.crt') return send(res, 200, identity.der(), { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="panel.crt"' });
    // A custom header cannot be sent by another website without our consent, so it blocks cross-site presses.
    if (req.method !== 'GET' && req.headers['x-deck'] !== '1') return send(res, 403, { error: INVALID });

    if (route === 'POST /api/pair') {
      const { pin, replace } = await readBody(req);
      const token = devices.pair({ pin, replace, agent: req.headers['user-agent'], local: !secure });
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(token, secure) });
    }
    // The reporting script has no cookie, so it is believed only while the same tablet has the panel open.
    if (route === 'POST /api/tablet') {
      if (![...streams].some((s) => s.from === from)) return send(res, 401, { error: 'pair' });
      tablets.note(from, await readBody(req));
      return send(res, 200, { ok: true });
    }

    const token = tokenOf(req, secure), device = devices.find(token, !secure);
    if (!device) return send(res, 401, { error: 'pair' });
    if (devices.renew(device)) res.setHeader('Set-Cookie', cookie(token, secure));
    if (!Object.hasOwn(routes, route)) return send(res, 404, { error: 'Nenalezeno.' });
    const answer = await routes[route]({ req, res, url, from, device, q: (name) => url.searchParams.get(name) || '', body: (limit) => readBody(req, limit) });
    if (res.headersSent) return;
    if (answer?.raw) return send(res, 200, answer.raw, answer.headers);
    if (answer === null && url.pathname !== '/api/weather') return send(res, 404, { error: 'Nenalezeno.' });
    return send(res, 200, answer);
  }

  const { front, renew, close } = createFront((req, res) => {
    handle(req, res).catch((e) => {
      if (res.headersSent) return res.end();
      send(res, e.status || 400, { error: FRIENDLY[e.message] || e.message || 'Nepovedlo se.', ...e.more });
    });
  }, identity.options(), { isThisPC, ...limits });

  const timers = [];
  return {
    front,
    routes: Object.keys(routes),
    identity,
    devices,
    only,
    config,
    async start() {
      ask('pickclose').catch(() => {});
      // The panel is worth having even when Windows does not tell which apps there are.
      const apps = await pictures.loadApps().catch((e) => { console.error('Seznam aplikací se nenačetl:', e.message); return []; });
      config.load(apps);
      // When it is not clear what is still needed, nothing is deleted.
      try { pictures.dropUnused(config.get(), config.aside()); } catch (e) { log(`Nepoužité obrázky zůstaly: ${e.message}`); }
      discord.start();
      await stats.start();
      timers.push(
        setInterval(notices.check, 1000),
        setInterval(() => { if (streams.size) windows.check(); }, 2000),
        setInterval(() => { for (const s of streams) push(s, ':\n\n'); }, 20000),
        // With a new address of the PC comes a new certificate; the key in it stays the same.
        setInterval(() => { try { if (identity.refresh()) renew(identity.options()); } catch (e) { console.error('Certifikát se nepodařilo obnovit:', e.message); } }, 60000),
      );
    },
    async stop() {
      timers.forEach(clearInterval);
      const inTime = (p) => atMost(1500, p.catch(() => {}));
      await inTime(mouse.releaseAll());
      // Discord must not stay outside the screen.
      if (share.busy) await inTime(share.close());
      devices.flush();
      discord.stop();
      stats.stop();
      helper.stop();
      await inTime(close());
    },
  };
}

module.exports = { createApp };
