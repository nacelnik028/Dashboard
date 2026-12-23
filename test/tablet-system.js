'use strict';
// Installs the tablet's system for real, updates it and takes it away again. It changes how the computer starts, so it is only
// for a Linux that is thrown away afterwards: GitHub runs it after every push (.github/workflows/test.yml).
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const diagnostics = require('node:diagnostics_channel');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { startPanel, wait } = require('./lib/panel.js');
const { createIdentity } = require('../lib/cert.js');
const { addresses } = require('../lib/net.js');
const { sign } = require('../dashboard-os/sign.js');

if (process.env.DASHBOARD_THROWAWAY !== 'yes' || process.platform !== 'linux' || process.getuid() !== 0) {
  console.error('Tohle přenastaví celý počítač. Je to jen pro zkušební Linux na GitHubu.');
  process.exit(1);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'system-')), PC = addresses()[0], PORT = 8420, SHARE = '/usr/local/share/dashboard';
const folder = (name) => { fs.mkdirSync(path.join(dir, name), { recursive: true }); return path.join(dir, name); };
function sh(cmd, ...args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { text += d; });
    p.on('close', (code) => resolve({ code, text }));
  });
}
async function must(cmd, ...args) { const r = await sh(cmd, ...args); assert.equal(r.code, 0, `${cmd} ${args.join(' ')}\n${r.text.slice(-3000)}`); return r.text; }
const step = (text) => console.log(`\n== ${text}`);

// Everything that anybody asks the pretended PC for.
let asked = [];
diagnostics.subscribe('http.server.request.start', ({ request, server }) => { if (server !== github) asked.push({ url: request.url, browser: /Chrome/.test(request.headers['user-agent'] || '') }); });
async function pc(name) {
  const ends = [], p = await startPanel({ after: (f) => ends.push(f) }, { dir: folder(name), at: PORT, host: '0.0.0.0' });
  return { code: p.app.identity.code, stop: async () => { for (const f of ends) await f(); } };
}
async function panelShown(seconds = 60) {
  asked = [];
  for (let i = 0; i < seconds; i++) { if (asked.some((a) => a.browser && a.url.startsWith('/api/'))) return; await wait(1000); }
  assert.fail('prohlížeč panel nenačetl');
}
const browser = async () => (await sh('pgrep', '-o', '-u', 'dashboard', '-f', '--', '--kiosk')).text.trim();

// A pretended GitHub with its own key, so versions for this test can be signed.
const key = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey, id = createIdentity(folder('github'), () => ({ dns: ['localhost'], ips: ['127.0.0.1'] }));
let onGitHub = '';
const github = https.createServer(id.options(), (req, res) => res.end(onGitHub)).listen(9443, '127.0.0.1');
const change = (text, a, b) => { assert.ok(text.includes(a), a); return text.replace(a, () => b); };
const version = (text) => /^RELEASE=(\d+)$/m.exec(text)[1], installed = () => version(fs.readFileSync(SHARE + '/setup.sh', 'utf8'));

(async () => {
  const original = fs.readFileSync(path.join(__dirname, '..', 'dashboard-os', 'setup.sh'), 'utf8');
  const one = sign(change(original, 'https://raw.githubusercontent.com/nacelnik028/Dashboard/main/dashboard-os/setup.sh', 'https://localhost:9443/setup.sh'), key);
  const two = sign(change(one, '<title>Dashboard</title>', '<title>Panel</title>'), key);
  const broken = sign(change(two, "<<'SESSION'\n#!/bin/bash\n", "<<'SESSION'\n#!/bin/bash\nexit 1\n"), key);
  const setup = path.join(dir, 'setup.sh');
  fs.writeFileSync(setup, one);
  fs.writeFileSync('/usr/local/share/ca-certificates/test-github.crt', id.options().cert);
  await must('update-ca-certificates');

  step('Cizí otisk PC instalaci zastaví');
  let p = await pc('pc');
  const refused = await sh('bash', setup, PC, '0000 0000 0000 0000');
  assert.notEqual(refused.code, 0);
  assert.match(refused.text, /otisk nesedí/);
  assert.ok(!fs.existsSync('/etc/dashboard.conf'));

  step('Instalace');
  console.log((await must('bash', setup, PC, p.code)).split('\n').slice(-12).join('\n'));
  assert.equal(installed(), version(one));
  await must('systemd-analyze', 'verify', '/etc/systemd/system/dashboard.service', '/etc/systemd/system/dashboard-update.service', '/etc/systemd/system/dashboard.target');
  assert.match(await must('systemctl', 'get-default'), /dashboard\.target/);
  assert.match(fs.readFileSync('/boot/grub/grub.cfg', 'utf8'), /Bezna plocha/);

  step('Panel se ukáže (obrazovka je jen v paměti)');
  fs.mkdirSync('/etc/systemd/system/dashboard.service.d', { recursive: true });
  fs.writeFileSync('/etc/systemd/system/dashboard.service.d/test.conf', '[Service]\nEnvironment=WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1\n');
  await must('systemctl', 'daemon-reload');
  await must('systemctl', 'start', 'dashboard.service');
  await panelShown();

  step('PC se vypne: otevřený panel zůstane');
  const before = await browser();
  assert.match(before, /^\d+$/);
  await p.stop();
  await wait(25000);
  assert.equal(await browser(), before);

  step('Na adrese PC odpovídá jiný počítač: tablet s ním nemluví');
  p = await pc('cizi');
  await must('systemctl', 'restart', 'dashboard.service');
  asked = [];
  await wait(20000);
  assert.deepEqual(asked, []);
  assert.match((await sh('pgrep', '-a', '-u', 'dashboard', '-f', 'wait.html')).text, /wait\.html#klic/);
  await p.stop();
  p = await pc('pc');
  await panelShown();

  step('Aktualizace na novou verzi');
  onGitHub = two;
  console.log(await must('/usr/local/sbin/dashboard-update'));
  assert.equal(installed(), version(two));
  assert.match(fs.readFileSync(SHARE + '/wait.html', 'utf8'), /<title>Panel</);

  step('Verze, se kterou panel nenaběhne: tablet se vrátí');
  onGitHub = broken;
  const failed = await sh('/usr/local/sbin/dashboard-update');
  console.log(failed.text);
  assert.equal(failed.code, 1);
  assert.match(failed.text, /poslední verze, se kterou panel fungoval/);
  assert.equal(installed(), version(two));
  await must('systemctl', 'restart', 'dashboard.service');
  await panelShown();

  step('Verze podepsaná cizím klíčem');
  onGitHub = sign(broken, crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey);
  const alien = await sh('/usr/local/sbin/dashboard-update');
  assert.match(alien.text, /nemá platný podpis/);
  assert.equal(installed(), version(two));

  step('Ruční návrat a odinstalování');
  console.log(await must('/usr/local/sbin/dashboard-update', '--back'));
  assert.equal(installed(), version(one));
  await must('bash', setup, '--undo');
  assert.match(await must('systemctl', 'get-default'), /graphical\.target/);
  await must('systemctl', 'stop', 'dashboard.service');
  await p.stop();
  console.log('\nVšechno v pořádku.');
  process.exit(0);
})().catch(async (e) => {
  console.error(e);
  console.error((await sh('journalctl', '-b', '-u', 'dashboard', '-n', '80', '--no-pager')).text);
  console.error((await sh('ps', '-u', 'dashboard', '-o', 'pid,args')).text.slice(0, 4000));
  process.exit(1);
});
