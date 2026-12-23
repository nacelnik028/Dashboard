'use strict';
// The tablet's own system: signed updates, going back when a new version does not work, and recognising the right PC.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { bash, inside, run } = require('./lib/bash.js');
const { startPanel } = require('./lib/panel.js');
const { isSigned, sign } = require('../dashboard-os/sign.js');

const SETUP = fs.readFileSync(path.join(__dirname, '..', 'dashboard-os', 'setup.sh'), 'utf8');
const newKey = () => crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
// A script that setup.sh writes on the tablet.
function part(name, mark) {
  const found = [...SETUP.matchAll(new RegExp(`^cat >>? ${name.replaceAll('/', '\\/')}\\.new <<'${mark}'\\n([\\s\\S]*?)\\n${mark}$`, 'gm'))].at(-1);
  assert.ok(found, name);
  return found[1] + '\n';
}

test('setup.sh je podepsaný (po změně spusť: npm run sign)', () => {
  assert.ok(isSigned(SETUP));
  assert.ok(!isSigned(SETUP.replace('set -euo pipefail', 'set -euo pipefail ')));
  assert.ok(!SETUP.includes('\r'));
});

test('podpis: číslo verze vždycky roste a cizí klíč se nepočítá', () => {
  const key = newKey(), text = `#!/bin/bash\nRELEASE=0\nRELEASE_KEY='-----BEGIN PUBLIC KEY-----\n-----END PUBLIC KEY-----'\necho ahoj\n`;
  const version = (s) => Number(/^RELEASE=(\d+)$/m.exec(s)[1]), day = new Date('2027-01-02');
  const one = sign(text, key, day), two = sign(one.replace('ahoj', 'nazdar'), key, day);
  assert.deepEqual([version(one), version(two)], [2027010201, 2027010202]);
  assert.ok(isSigned(one) && isSigned(two));
  assert.equal(two.match(/# podpis: /g).length, 1);
  const alien = sign(one, newKey(), day).split('\n').at(-2);
  assert.ok(!isSigned(one.replace(/# podpis: .*/, alien)));
});

const skip = !bash && 'není tu bash';

test('skripty pro tablet mají správnou syntaxi', { skip }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablet-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const all = { setup: SETUP, check: fs.readFileSync(path.join(__dirname, '..', 'dashboard-os', 'check.sh'), 'utf8'), session: part('/usr/local/bin/dashboard-session', 'SESSION'), updater: part('/usr/local/sbin/dashboard-update', 'UPDATER') };
  for (const [name, text] of Object.entries(all)) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, text);
    assert.deepEqual(await run('-n', [inside(file)]), { code: 0, text: '' }, name);
  }
});

// A tablet in a folder: GitHub, systemd and the browser are pretended, the updater is the real one.
function tablet(t, { installed = 5 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablet-')), share = path.join(dir, 'share'), key = newKey();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(share);
  const file = (f) => path.join(share, f), read = (f) => (fs.existsSync(file(f)) ? fs.readFileSync(file(f), 'utf8') : null);
  // Versions of setup.sh for tests only write down who ran.
  const make = (version, { by = key, extra = '' } = {}) => {
    const body = `#!/bin/bash\nRELEASE=${version}\n${extra}\necho ${version} > "$DASHBOARD_SHARE/running"\n`;
    return body + '# podpis: ' + crypto.sign('sha256', Buffer.from(body), by).toString('base64') + '\n';
  };
  // Functions instead of programs: starting a program for every step takes long on Windows.
  const stubs = `
curl() {
  while [ "$1" != -o ]; do shift; done
  [ -e "$DASHBOARD_SHARE/../github" ] || return 6
  cat "$DASHBOARD_SHARE/../github" > "$2"
}
systemctl() {
  local v; read -r v < "$DASHBOARD_SHARE/running"
  if [[ " $BROKEN " == *" $v "* ]]; then echo ActiveState=active; echo "NRestarts=$SECONDS$RANDOM"; else echo ActiveState=active; echo NRestarts=0; fi
}
pgrep() { [ -z "$NOBROWSER" ]; }
sleep() { :; }
sync() { :; }
`;
  fs.writeFileSync(file('release.pem'), crypto.createPublicKey(key).export({ type: 'spki', format: 'pem' }));
  fs.writeFileSync(file('setup.sh'), make(installed));
  fs.writeFileSync(file('running'), installed + '\n');
  fs.writeFileSync(path.join(dir, 'cmdline'), 'quiet splash');
  fs.writeFileSync(path.join(dir, 'updater'), `${stubs}\nurl=https://example.invalid/setup.sh\n${part('/usr/local/sbin/dashboard-update', 'UPDATER')}`);
  return {
    dir, make, read, file, env: {},
    github: (text) => fs.writeFileSync(path.join(dir, 'github'), text),
    boot(...args) { return run(inside(path.join(dir, 'updater')), args, { ...this.env, DASHBOARD_SHARE: inside(share), DASHBOARD_CMDLINE: inside(path.join(dir, 'cmdline')) }); },
    has: () => [read('running').trim(), /RELEASE=(\d+)/.exec(read('setup.sh'))[1], read('trial') === null].join(' '),
  };
}

// Each has its own tablet, so they can run side by side.
describe('aktualizace', { skip, concurrency: 4 }, () => {
  test('novější podepsaná verze se nainstaluje a starou si tablet nechá', async (t) => {
    const x = tablet(t);
    assert.equal((await x.boot()).code, 0, 'bez internetu se nic neděje');
    x.github(x.read('setup.sh'));
    assert.match((await x.boot()).text, /aktuální/);
    x.github(x.make(6));
    const r = await x.boot();
    assert.match(r.text, /nová verze funguje/, r.text);
    assert.equal(x.has(), '6 6 true');
    assert.match(x.read('setup.old.sh'), /RELEASE=5/);
    assert.match((await x.boot('--back')).text, /předchozí verze/);
    assert.equal(x.has(), '5 5 true');
    assert.match((await x.boot()).text, /nefunguje/, 'vrácenou verzi už znovu nenainstaluje');
    assert.equal(x.has(), '5 5 true');
  });

  test('bez platného podpisu ani starší verze se nespustí', async (t) => {
    const x = tablet(t), good = x.make(6);
    const bad = { cizi: x.make(7, { by: newKey() }), upravena: good.replace('echo 6', 'echo 666'), bezPodpisu: good.split('\n').slice(0, -2).join('\n') + '\n', pripsana: good + 'rm -rf /tmp/nic\n', prazdna: '' };
    for (const [name, text] of Object.entries(bad)) {
      x.github(text);
      const r = await x.boot();
      assert.equal(r.code, 1, name);
      assert.match(r.text, /nemá platný podpis/, name);
      assert.equal(x.has(), '5 5 true', name);
    }
    x.github(x.make(4));
    assert.match((await x.boot()).text, /nic novějšího/);
    assert.equal(x.has(), '5 5 true');
  });

  test('když panel s novou verzí neběží, vrátí se stará a po třech pokusech je klid', async (t) => {
    const x = tablet(t);
    x.env.BROKEN = '6';
    x.github(x.make(6));
    for (let i = 0; i < 3; i++) {
      const r = await x.boot();
      assert.equal(r.code, 1, r.text);
      assert.match(r.text, /poslední verze, se kterou panel fungoval/);
      assert.equal(x.has(), '5 5 true');
    }
    assert.match((await x.boot()).text, /čekám na další/);
    x.github(x.make(7));
    assert.equal((await x.boot()).code, 0);
    assert.equal(x.has(), '7 7 true');
    // The service runs, but the browser in it does not.
    x.env.NOBROWSER = '1';
    x.github(x.make(8));
    assert.equal((await x.boot()).code, 1);
    assert.equal(x.has(), '7 7 true');
  });

  test('spadlá instalace i vypnutí uprostřed zkoušky skončí u staré verze', async (t) => {
    const x = tablet(t);
    x.github(x.make(6, { extra: 'echo 6 > "$DASHBOARD_SHARE/running"; exit 1' }));
    assert.equal((await x.boot()).code, 1);
    assert.equal(x.has(), '5 5 true');
    fs.writeFileSync(x.file('trial'), '');
    fs.writeFileSync(x.file('running'), '8\n');
    x.github(x.make(5));
    assert.match((await x.boot()).text, /minule nerozběhla/);
    assert.equal(x.has(), '5 5 true');
  });

  test('v běžné ploše počká', async (t) => {
    const x = tablet(t);
    x.github(x.make(6));
    fs.writeFileSync(path.join(x.dir, 'cmdline'), 'quiet systemd.unit=graphical.target');
    assert.match((await x.boot()).text, /počká/);
    assert.equal(x.has(), '5 5 true');
  });
});

test('tablet pozná svoje PC podle klíče a s cizím se nebaví', { skip }, async (t) => {
  const p = await startPanel(t), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablet-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // The same lines the tablet runs, only with the port of this test.
  const session = part('/usr/local/bin/dashboard-session', 'SESSION').replaceAll('8420', String(p.port));
  const head = session.slice(session.indexOf('url='), session.indexOf('flags=(')), asks = session.slice(session.indexOf('ask()'), session.indexOf('# Baterii a verzi'));
  const script = (key) => { const f = path.join(dir, 'try'); fs.writeFileSync(f, `HOME=${inside(dir)}\nPC=127.0.0.1\nKEY=${key}\n${head}\n${asks}\nup\necho "$? $KEY"\n`); return inside(f); };
  assert.equal((await run(script(''))).text.trim(), `0 ${p.app.identity.pin}`, 'poprvé si klíč zapamatuje');
  assert.equal(fs.readFileSync(path.join(dir, 'pc-key'), 'utf8').trim(), p.app.identity.pin);
  const other = crypto.createHash('sha256').update('jiné PC').digest('base64');
  assert.equal((await run(script(other))).text.trim().split(/\s+/).at(-2), '90');
});
