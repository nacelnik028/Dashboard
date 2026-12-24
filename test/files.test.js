'use strict';
// Parts that have to fit together: pages with their scripts, and the server with helper.ps1.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startPanel, wait } = require('./lib/panel.js');
const { createHelper } = require('../lib/helper.js');

const root = path.join(__dirname, '..'), read = (...f) => fs.readFileSync(path.join(root, ...f), 'utf8');
const scripts = fs.readdirSync(path.join(root, 'public', 'js')).filter((f) => f.endsWith('.js'));
// All scripts that a page loads, one through another.
function loaded(first) {
  const all = new Set();
  (function add(f) {
    if (all.has(f)) return;
    all.add(f);
    for (const [, next] of read('public', 'js', f).matchAll(/^import .*?'\.\/([\w-]+\.js)';/gms)) add(next);
  })(first);
  return [...all];
}

test('stránky: každý skript se načte a každý prvek, po kterém sahá, existuje', async (t) => {
  const p = await startPanel(t), used = new Set();
  for (const [url, first] of [['/', 'panel.js'], ['/editor', 'editor.js']]) {
    const page = (await p.ask('GET', url)).text, ids = new Set([...page.matchAll(/ id="(\w+)"/g)].map((m) => m[1]));
    assert.ok(!/<!-- [a-z]+\.html -->/.test(page));
    assert.ok(page.includes(`src="/js/${first}"`));
    for (const f of loaded(first)) {
      used.add(f);
      const r = await p.ask('GET', '/js/' + f);
      assert.equal(r.status, 200, f);
      assert.match(r.headers['content-type'], /javascript/);
      const missing = [...r.text.matchAll(/\$\('(\w+)'\)/g)].map((m) => m[1]).filter((id) => !ids.has(id));
      assert.deepEqual(missing, [], `${url} ${f}`);
    }
  }
  assert.deepEqual(scripts.filter((f) => !used.has(f)), [], 'nepoužité skripty');
  for (const hidden of ['/keyform.html', '/js/package.json', '/../server.js', '/setup.sh']) assert.notEqual((await p.ask('GET', hidden)).status, 200, hidden);
});

test('skripty si z ostatních berou jen to, co tam je', () => {
  const gives = Object.fromEntries(scripts.map((f) => [f, new Set([...read('public', 'js', f).matchAll(/^export (?:async )?(?:function|const|let) ([\w$]+)/gm)].map((m) => m[1]))]));
  for (const f of scripts) {
    for (const [, names, from] of read('public', 'js', f).matchAll(/^import \{([^}]*)\} from '\.\/([\w-]+\.js)';/gm)) {
      for (const n of names.split(',').map((x) => x.trim())) assert.ok(gives[from]?.has(n), `${f} chce ${n} z ${from}`);
    }
  }
});

test('panel volá jen cesty, které server zná', async (t) => {
  const p = await startPanel(t), known = new Set([...p.app.routes, 'POST /api/pair']);
  for (const f of scripts) {
    for (const [, method, url] of read('public', 'js', f).matchAll(/api\('([A-Z]+)', ['`](\/api\/[\w/]+)/g)) assert.ok(known.has(`${method} ${url}`), `${f}: ${method} ${url}`);
  }
});

const helper = read('helper.ps1');
test('helper.ps1 umí všechno, co po něm server chce', () => {
  const knows = new Set([...helper.matchAll(/^ {4}'(\w+)'\s*\{/gm)].map((m) => m[1]));
  for (const dir of ['lib', 'lib/routes']) {
    for (const f of fs.readdirSync(path.join(root, dir)).filter((x) => x.endsWith('.js'))) {
      for (const [, cmd] of read(dir, f).matchAll(/\bask\('(\w+)'/g)) assert.ok(knows.has(cmd), `${f} chce ${cmd}`);
    }
  }
  // Windows PowerShell reads a file without a mark as an old code page, so other letters would break.
  assert.ok(/^[\x00-\x7F]*$/.test(helper));
});

test('helper.ps1 opravdu běží (jen čte, nic nemačká)', { skip: process.platform !== 'win32' && 'jen ve Windows' }, async (t) => {
  const h = createHelper();
  t.after(() => h.stop());
  const state = await h.ask('state', {}, 60000);
  assert.ok('volume' in state && Array.isArray(JSON.parse(state.net)));
  const open = JSON.parse(await h.ask('windows'));
  assert.ok(open.every((w) => typeof w.front === 'boolean') && open.filter((w) => w.front).length <= 1);
  assert.ok(await h.ask('screens') >= 1);
  assert.equal(await h.ask('press', { stamp: -1, n: 0 }), false, 'starý seznam se nepoužije');
  await assert.rejects(h.ask('nesmysl'), /unknown-command/);
  await wait(50);
});
