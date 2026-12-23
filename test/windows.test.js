'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { startPanel, wait } = require('./lib/panel.js');
const { belongs } = require('../lib/windows.js');

const none = () => false;
const win = (file, id = '') => ({ handle: 1, id, path: file });

test('okno patří té aplikaci, které opravdu je', () => {
  const discord = { appId: 'com.squirrel.Discord.Discord', path: 'C:\\U\\Discord\\Discord.exe', args: '' };
  assert.ok(belongs(win('C:\\U\\Discord\\app-1.0.9275\\Discord.exe'), discord, none), 'Discord běží ze složky s verzí');
  assert.ok(!belongs(win('C:\\U\\Discord\\app-1.0.9275\\Update.exe'), discord, none));

  const chrome = { appId: 'Chrome', path: 'C:\\Chrome\\chrome.exe', args: '--source-shortcut-location=start-menu' };
  assert.ok(belongs(win('C:\\Chrome\\chrome.exe', 'Chrome'), chrome, none), 'okno se hlásí samo');
  assert.ok(!belongs(win('C:\\Chrome\\chrome.exe', 'Chrome._crx_abc'), chrome, none), 'zástupce s parametry se podle programu nepáruje');

  const code = { appId: 'VSCode', path: 'C:\\Code\\Code.exe', args: '' };
  assert.ok(belongs(win('c:\\code\\CODE.EXE'), code, none), 'na velikosti písmen nezáleží');
  assert.ok(!belongs(win('C:\\Code\\Code.exe', 'Jina'), code, (id) => id === 'Jina'), 'okno jiné známé aplikace');
  assert.ok(belongs(win('C:\\Code\\Code.exe', 'Neznama'), code, none));

  const steam = { appId: 'Steam', path: 'C:\\Steam\\steam.exe', args: '' };
  assert.ok(belongs(win('C:\\Steam\\bin\\cef\\cef.win7x64\\steamwebhelper.exe'), steam, none));
  assert.ok(!belongs(win('C:\\Steam\\steamapps\\common\\RimWorld\\RimWorldWin64.exe'), steam, none), 'hra není Steam');

  const game = { appId: 'steam://rungameid/294100', folder: 'C:\\Steam\\steamapps\\common\\RimWorld' };
  assert.ok(belongs(win('C:\\Steam\\steamapps\\common\\RimWorld\\RimWorldWin64.exe'), game, none));
  assert.ok(!belongs(win('C:\\Steam\\steamapps\\common\\RimWorld 2\\hra.exe'), game, none), 'jen celý název složky');
  assert.ok(!belongs(win('C:\\x.exe'), { appId: 'steam://rungameid/1', folder: '' }, none), 'nenainstalovaná hra');

  const files = { appId: 'Microsoft.Windows.Explorer', path: '::{52205FD8}', args: '' };
  assert.ok(belongs(win('C:\\Windows\\explorer.exe'), files, none));
  assert.ok(!belongs(win(''), { appId: 'x', path: '', args: '' }, none), 'okno, o kterém nic nevíme');
});

const CONFIG = { pages: [{ id: 'p', name: 'A', buttons: [
  { id: 'code', label: 'Kód', type: 'app', appId: 'code' }, { id: 'game', label: 'Hra', type: 'app', appId: 'steam://rungameid/42' },
  { id: 'web', label: 'Web', type: 'url', url: 'https://a.cz/' }, { id: 'all', label: 'Obojí', type: 'series', steps: [{ button: 'code' }] }] }] };
async function panel(t, answers = {}) {
  const steam = fs.mkdtempSync(path.join(os.tmpdir(), 'steam-')), more = path.join(steam, 'druha');
  t.after(() => fs.rmSync(steam, { recursive: true, force: true }));
  for (const d of [steam, more]) fs.mkdirSync(path.join(d, 'steamapps'), { recursive: true });
  fs.writeFileSync(path.join(steam, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "0" { "path" ${JSON.stringify(steam)} }\n "1" { "path" ${JSON.stringify(more)} }\n}`);
  fs.writeFileSync(path.join(more, 'steamapps', 'appmanifest_42.acf'), '"AppState"\n{\n "appid" "42"\n "installdir" "Moje hra"\n}');
  const open = [], game = path.join(more, 'steamapps', 'common', 'Moje hra', 'hra.exe');
  const p = await startPanel(t, { files: { 'config.json': CONFIG }, answers: { steam: () => steam,
    apps: () => [{ name: 'Kód', id: 'code' }, { name: 'Hra', id: 'steam://rungameid/42' }],
    target: ({ appId }) => (appId === 'code' ? { path: 'C:\\Code.exe', args: '' } : { path: appId, args: '' }), windows: () => JSON.stringify(open), ...answers } });
  const { cookie } = await p.pair();
  return { ...p, cookie, open, game, press: (id, how) => p.ask('POST', '/api/press', { cookie, body: { id, how } }), did: () => p.helper.calls.filter((c) => ['app', 'open', 'front', 'close'].includes(c.cmd)).map((c) => [c.cmd, c.handle ?? c.handles ?? c.appId ?? c.target]) };
}

test('ťuknutí na běžící aplikaci přepne na její okno, jinak ji spustí', async (t) => {
  const p = await panel(t);
  await p.press('code');
  p.open.push({ handle: 7, id: '', path: 'C:\\Code.exe' }, { handle: 8, id: '', path: 'C:\\Code.exe' }, { handle: 9, id: '', path: p.game });
  await p.press('code');
  await p.press('game');
  await p.press('all');
  await p.press('code', 'new');
  assert.deepEqual(p.did(), [['app', 'code'], ['front', 7], ['front', 9], ['front', 7], ['app', 'code']]);
});

test('zavřít jde jen to, co běží, a zavřou se všechna okna aplikace', async (t) => {
  const p = await panel(t);
  assert.match((await p.press('code', 'close')).json.error, /neběží/);
  p.open.push({ handle: 7, id: '', path: 'C:\\Code.exe' }, { handle: 9, id: '', path: 'C:\\jine.exe' }, { handle: 8, id: '', path: 'C:\\Code.exe' });
  assert.equal((await p.press('code', 'close')).status, 200);
  for (const [id, how] of [['web', 'close'], ['web', 'new'], ['code', 'kill']]) assert.equal((await p.press(id, how)).status, 400, id + how);
  assert.deepEqual(p.did(), [['close', [7, 8]]]);
});

test('když se okna nepřečtou, aplikace se spustí jako dřív', async (t) => {
  const p = await panel(t, { windows: () => { throw new Error('helper-timeout'); } });
  assert.equal((await p.press('code')).status, 200);
  assert.deepEqual(p.did(), [['app', 'code']]);
});

test('panel ví, co běží, a ptá se, jen když se na něj někdo dívá', async (t) => {
  const p = await panel(t), state = async () => (await p.ask('GET', '/api/state', { cookie: p.cookie })).json;
  p.open.push({ handle: 9, id: '', path: p.game });
  await wait(2300);
  assert.deepEqual([(await state()).running, p.helper.of('windows').length], [[], 0]);
  const events = await new Promise((done) => https.get({ host: '127.0.0.1', port: p.port, path: '/api/events', headers: { Cookie: p.cookie }, rejectUnauthorized: false, agent: false }, done));
  await wait(300);
  assert.deepEqual((await state()).running, ['game']);
  events.destroy();
});

test('výstupy zvuku jsou ve stavu PC', async (t) => {
  const outputs = [{ id: 'a', name: 'Sluchátka', current: true }];
  const p = await panel(t, { state: () => ({ volume: 1, muted: 0, mic: 0, net: '[0,0]', media: null, outputs: JSON.stringify(outputs) }) });
  assert.deepEqual((await p.ask('GET', '/api/state', { cookie: p.cookie })).json.outputs, outputs);
});
