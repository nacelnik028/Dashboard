'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { startPanel, wait } = require('./lib/panel.js');
const { folderOf, createProject } = require('../lib/project.js');
const { readGit } = require('../lib/git.js');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  return dir;
}
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const write = (dir, name, text = name) => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); };
function repo(t, files = ['a.txt']) {
  const dir = temp(t);
  git(dir, 'init', '-b', 'main');
  for (const f of files) write(dir, f);
  if (files.length) { git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'První: "verze" 🎄'); }
  return dir;
}

test('složka se pozná z titulku okna VS Code', () => {
  const folders = ['TRMNL', 'dashboard', 'moje - věci', 'věci', 'Visual Studio Code', 'main.js'].map((name, i) => ({ name, path: '/' + name, at: 10 - i }));
  const of = (title) => folderOf(title, folders)?.name ?? null;
  assert.equal(of('rozvrh.yml - TRMNL - Visual Studio Code'), 'TRMNL');
  assert.equal(of('● rozvrh.yml - TRMNL - Visual Studio Code'), 'TRMNL', 'neuložený soubor');
  assert.equal(of('dashboard - Visual Studio Code'), 'dashboard', 'bez otevřeného souboru');
  assert.equal(of('● main.js - dashboard - Visual Studio Code [Administrator]'), 'dashboard', 'soubor se jmenuje jako jiná složka');
  assert.equal(of('a - b.txt - moje - věci - Visual Studio Code'), 'moje - věci', 'pomlčka v názvu složky');
  assert.equal(of('Welcome - Visual Studio Code'), null, 'bez složky');
  assert.equal(of('Visual Studio Code'), null);
  assert.equal(of('x - trmnl2 - Visual Studio Code'), null, 'jen celý název');
  const twins = [{ name: 'web', path: '/stare/web', at: 1 }, { name: 'web', path: '/nove/web', at: 2 }];
  assert.equal(folderOf('a - web - Visual Studio Code', twins).path, '/nove/web', 'ze stejných ta použitá naposled');
});

function records(t, folders) {
  const dir = temp(t);
  folders.forEach((f, i) => {
    write(dir, `User/workspaceStorage/${i}/workspace.json`, typeof f === 'string' ? JSON.stringify({ folder: pathToFileURL(f).href }) : JSON.stringify(f));
    write(dir, `User/workspaceStorage/${i}/state.vscdb`);
  });
  return dir;
}
const EXE = 'C:\\Programs\\Microsoft VS Code\\Code.exe';
const win = (title, file = EXE) => ({ handle: 1, id: '', path: file, title, front: false });

test('projekt je z naposledy použitého okna VS Code a cesta ze záznamů VS Code', async (t) => {
  const work = temp(t), one = path.join(work, 'Můj projekt'), two = path.join(work, 'druhý');
  const dir = records(t, [one, two, { folder: 'vscode-remote://wsl/home/x' }, { workspace: 'file:///x.code-workspace' }]);
  write(dir, 'User/workspaceStorage/vadny/workspace.json', '{');
  fs.mkdirSync(path.join(dir, 'User/workspaceStorage/prazdny'));
  const find = (...open) => createProject({ windows: { open: () => open }, vscode: dir }).find();
  assert.deepEqual(await find(win('Můj projekt - Chrome', 'C:\\chrome.exe'), win('a.js - druhý - Visual Studio Code'), win('b.js - Můj projekt - Visual Studio Code')), { name: 'druhý', path: two });
  assert.deepEqual(await find(win('b.js - Můj projekt - Visual Studio Code')), { name: 'Můj projekt', path: one });
  assert.equal(await find(win('Welcome - Visual Studio Code')), null, 'okno bez složky');
  assert.equal(await find(win('x', 'C:\\jine.exe')), undefined, 'VS Code neběží');
  assert.equal(await createProject({ windows: { open: () => [win('a - b - Visual Studio Code')] }, vscode: path.join(dir, 'neni') }).find(), null);
});

test('git: co půjde do commitu a co je jen změněné', async (t) => {
  const dir = repo(t, ['a.txt', 'b.txt', 'stará.txt', 'pryč.txt', 'c.txt']);
  write(dir, 'a.txt', 'nové'); git(dir, 'add', 'a.txt'); write(dir, 'a.txt', 'ještě novější');
  write(dir, 'b.txt', 'nové');
  git(dir, 'mv', 'stará.txt', 'nový název.txt');
  fs.rmSync(path.join(dir, 'pryč.txt'));
  write(dir, 'složka/x.txt'); write(dir, 'složka/y.txt');
  write(dir, 'přidaný.txt'); git(dir, 'add', 'přidaný.txt');
  const s = await readGit(dir), by = (list) => Object.fromEntries(list.files.map((f) => [f.path, f.kind]));
  assert.deepEqual([s.state, s.branch, s.remote, s.upstream, s.ahead, s.behind], ['git', 'main', false, false, 0, 0]);
  assert.deepEqual(by(s.staged), { 'a.txt': 'edit', 'nový název.txt': 'moved', 'přidaný.txt': 'new' });
  assert.deepEqual(by(s.changed), { 'a.txt': 'edit', 'b.txt': 'edit', 'pryč.txt': 'gone', 'složka/': 'new' });
  assert.deepEqual([s.staged.n, s.changed.n], [3, 4]);
  assert.equal(s.last.text, 'První: "verze" 🎄');
  assert.ok(s.last.age >= 0 && s.last.age < 60);
});

test('git: co ještě není nahrané a co je potřeba stáhnout', async (t) => {
  const far = temp(t), dir = repo(t), other = temp(t);
  git(far, 'init', '--bare', '-b', 'main');
  git(dir, 'remote', 'add', 'origin', far);
  assert.deepEqual((({ remote, upstream }) => ({ remote, upstream }))(await readGit(dir)), { remote: true, upstream: false }, 'větev ještě nikdo nenahrál');
  git(dir, 'push', '-u', 'origin', 'main');
  git(other, 'clone', far, '.');
  write(other, 'od jiného.txt'); git(other, 'add', '-A'); git(other, 'commit', '-m', 'x'); git(other, 'push');
  write(dir, 'b.txt'); git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'dva'); write(dir, 'c.txt'); git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'tři');
  git(dir, 'fetch');
  const s = await readGit(dir);
  assert.deepEqual([s.upstream, s.ahead, s.behind, s.staged.n, s.changed.n], [true, 2, 1, 0, 0]);
});

test('git: neobvyklé stavy', async (t) => {
  const plain = temp(t);
  assert.deepEqual(await readGit(plain), { state: 'none' }, 'složka bez gitu');

  const fresh = repo(t, []);
  write(fresh, 'a.txt'); git(fresh, 'add', 'a.txt');
  const first = await readGit(fresh);
  assert.deepEqual([first.branch, first.last, first.staged.n], ['main', null, 1], 'ještě bez commitu');

  const dir = repo(t);
  git(dir, 'checkout', '-b', 'jiná'); write(dir, 'a.txt', 'jedna'); git(dir, 'commit', '-am', 'j');
  git(dir, 'checkout', 'main'); write(dir, 'a.txt', 'dvě'); git(dir, 'commit', '-am', 'd');
  assert.throws(() => git(dir, 'merge', 'jiná'));
  assert.deepEqual((await readGit(dir)).changed.files, [{ path: 'a.txt', kind: 'clash' }], 'konflikt');
  git(dir, 'merge', '--abort'); git(dir, 'checkout', '--detach');
  assert.equal((await readGit(dir)).branch, null, 'mimo větev');

  for (let i = 0; i < 150; i++) write(dir, `soubor ${i}.txt`);
  const many = (await readGit(dir)).changed;
  assert.deepEqual([many.n, many.files.length], [150, 100], 'pošle se jen začátek seznamu');

  const lost = await readGit(path.join(dir, 'neni'));
  assert.equal(lost.state, 'failed');
  assert.ok(lost.why);
  assert.match((await readGit(dir, 'git-ktery-neni')).why, /není nainstalovaný/);
});

test('git: čtení nic nespustí a nic nezapíše', async (t) => {
  const dir = repo(t), mark = path.join(dir, '.git', 'spusteno');
  write(dir, '.git/hak.sh', `#!/bin/sh\necho x > "${mark.replaceAll('\\', '/')}"\n`);
  fs.chmodSync(path.join(dir, '.git', 'hak.sh'), 0o755);
  git(dir, 'config', 'core.fsmonitor', '.git/hak.sh');
  // Same content, new time: an ordinary status would write that down into the index.
  fs.utimesSync(path.join(dir, 'a.txt'), new Date(), new Date(Date.now() + 5000));
  const index = path.join(dir, '.git', 'index'), before = fs.readFileSync(index);
  assert.equal((await readGit(dir)).changed.n, 0);
  assert.ok(!fs.existsSync(mark), 'nastavení projektu nic nespustilo');
  assert.ok(before.equals(fs.readFileSync(index)), 'soubory gitu zůstaly, jak byly');
});

test('panel se dozví stav gitu projektu, který je ve VS Code', async (t) => {
  const dir = repo(t), bare = temp(t);
  write(dir, 'b.txt');
  const open = [], vscode = records(t, [dir, bare]);
  const p = await startPanel(t, { vscode, answers: { windows: () => JSON.stringify(open) } }), { cookie } = await p.pair();
  const look = async () => (await p.ask('GET', '/api/git', { cookie })).json;
  assert.equal((await p.ask('GET', '/api/git')).status, 401, 'jen pro spárované');
  assert.deepEqual(await look(), { state: 'closed' });
  const events = await new Promise((done) => https.get({ host: '127.0.0.1', port: p.port, path: '/api/events', headers: { Cookie: cookie }, rejectUnauthorized: false, agent: false }, done));
  t.after(() => events.destroy());
  const now = async (title) => { open.splice(0, 9, win(title)); await wait(2300); return look(); };
  const s = await now(`b.txt - ${path.basename(dir)} - Visual Studio Code`);
  assert.deepEqual([s.state, s.name, s.branch, s.changed.files], ['git', path.basename(dir), 'main', [{ path: 'b.txt', kind: 'new' }]]);
  assert.ok(!JSON.stringify(s).includes(path.dirname(dir)), 'celá cesta se neposílá');
  assert.deepEqual(await now(`${path.basename(bare)} - Visual Studio Code`), { state: 'none', name: path.basename(bare) });
  assert.deepEqual(await now('Welcome - Visual Studio Code'), { state: 'nofolder' });
});
