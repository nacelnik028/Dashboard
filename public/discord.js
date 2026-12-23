'use strict';
// Discord page, call strip in the side panel and channel picker. Shares helpers with core.js and app.js.
let dc = { status: 'offline', recent: [] };
let stream = null, browsing = false, openGuild = '', talkingTo = null;
let board = false, boardFrom = '';

function listen() {
  stream?.close();
  stream = new EventSource('/api/events');
  stream.addEventListener('discord', (e) => { dc = JSON.parse(e.data); paintDiscord(); });
  stream.addEventListener('notices', (e) => gotNotices(JSON.parse(e.data)));
}

async function tell(url, body) {
  try { return await api('POST', url, body); } catch (e) { fail(e); }
}

// ---------- People ----------
function face2(m) {
  const f = el('span', 'face');
  f.dataset.user = m.id;
  const letter = () => { f.textContent = [...m.name][0]?.toUpperCase() || '?'; };
  if (!m.avatar) letter();
  else {
    const img = new Image();
    img.alt = '';
    img.onerror = letter;
    img.src = `/api/avatar?user=${m.id}&hash=${m.avatar}`;
    f.append(img);
  }
  return f;
}

// Rebuild only when somebody joins, leaves or changes; talking just toggles a class.
function people(box, make) {
  const list = dc.channel?.members || [];
  const key = JSON.stringify(list.map((m) => [m.id, m.name, m.avatar, m.muted, m.deaf, m.silenced]));
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.replaceChildren(...list.map(make));
  }
  for (const m of list) {
    for (const n of box.querySelectorAll(`[data-user="${m.id}"]`)) n.classList.toggle('speaking', m.speaking);
  }
}

// Home screen: a face with its name and, when it applies, a muted or deafened mark.
const stateText = (m) => (m.deaf ? ', neslyší' : m.muted ? ', ztlumený' : '');
function mate(m) {
  const f = face2(m), box = el('span', 'mate', f, el('small', '', m.name));
  if (m.deaf || m.muted) { box.classList.add('quieted'); box.append(el('span', 'mark', svg(m.deaf ? 'phonesOff' : 'micOff'))); }
  box.setAttribute('role', 'img');
  box.setAttribute('aria-label', m.name + stateText(m));
  return box;
}

function personTile(m) {
  const t = el('button', 'person', face2(m), el('span', 'name', m.name));
  if (m.deaf || m.muted) t.append(el('span', 'badge', svg(m.deaf ? 'phonesOff' : 'micOff')));
  if (m.silenced) t.classList.add('silenced');
  t.setAttribute('aria-label', m.name + stateText(m));
  if (m.id === dc.me) t.disabled = true;
  else t.onclick = () => openPerson(m.id);
  return t;
}

function openPerson(id) {
  const m = dc.channel?.members.find((x) => x.id === id);
  if (!m) return;
  talkingTo = id;
  $('personName').textContent = m.name;
  paintPerson(m);
  $('person').showModal();
}
function paintPerson(m) {
  personVol.set(m.volume);
  $('personNum').textContent = m.volume + ' %';
  $('personMute').textContent = m.silenced ? 'Zase poslouchat' : 'Ztlumit pro mě';
}

// ---------- Page ----------
function channelButton(c, sub) {
  const b = el('button', 'channel', svg('voice'), el('span', 'name', c.name));
  if (sub) b.append(el('span', 'sub', sub));
  if (dc.channel?.id === c.id) b.setAttribute('aria-current', 'true');
  b.dataset.id = c.id;
  b.onclick = async () => {
    b.classList.add('down');
    if (await tell('/api/discord/join', { channel: c.id })) { browsing = false; paintDiscord(); }
    b.classList.remove('down');
  };
  return b;
}

// ---------- Who is in which channel ----------
const crowd = new Map();
let watched = null;
function paintCrowd(wrap) {
  for (const b of wrap.querySelectorAll('.channel')) {
    const c = crowd.get(b.dataset.id), key = c ? JSON.stringify([c.count, c.people]) : '';
    if ((b.dataset.crowd || '') === key) continue;
    b.dataset.crowd = key;
    b.querySelector('.who')?.remove();
    if (!c) continue;
    const more = c.count - c.people.length;
    b.append(el('span', 'who', el('span', 'stack', ...c.people.map(face2)),
      el('span', 'names', c.people.map((p) => p.name).join(', ')), ...(more > 0 ? [el('span', 'more', '+' + more)] : [])));
  }
  for (const g of wrap.querySelectorAll('.guild')) {
    const n = [...crowd.values()].reduce((sum, c) => sum + (c.guild === g.dataset.id ? c.count : 0), 0);
    if ((g.dataset.count || '0') === String(n)) continue;
    g.dataset.count = n;
    g.querySelector('.count')?.remove();
    if (n) g.append(el('span', 'count', n));
  }
}
// Channels on screen are read every five seconds, all the others once a minute, and only while the page is open.
async function watchCrowd(wrap) {
  if (watched === wrap) return;
  watched = wrap;
  let full = 0;
  while (watched === wrap && wrap.isConnected && where === 'discord' && dc.status === 'ready') {
    if (!document.hidden) {
      const all = Date.now() - full > 60000, ids = [...wrap.querySelectorAll('.channel')].map((b) => b.dataset.id);
      try {
        const list = all || ids.length ? await api('GET', '/api/discord/people' + (all ? '' : '?ids=' + ids.join())) : [];
        if (watched !== wrap) return;
        if (all) { crowd.clear(); full = Date.now(); } else for (const id of ids) crowd.delete(id);
        for (const c of list) crowd.set(c.id, c);
        paintCrowd(wrap);
      } catch { /* the next round tries again */ }
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  if (watched === wrap) watched = null;
}

async function showGuild(id, box) {
  openGuild = id;
  for (const g of box.parentNode.querySelectorAll('.guild')) g.setAttribute('aria-pressed', g.dataset.id === id);
  try {
    const list = await api('GET', '/api/discord/channels?guild=' + id);
    if (openGuild !== id) return;
    box.replaceChildren(...list.map((c) => channelButton(c)));
    if (!list.length) box.textContent = 'Server nemá žádný hlasový kanál.';
    paintCrowd(box);
  } catch (e) { fail(e); }
}

async function browser() {
  const wrap = el('div', 'browser');
  if (dc.recent.length) {
    wrap.append(el('h2', '', 'Naposledy'), el('div', 'channels', ...dc.recent.map((c) => channelButton(c, c.guild))));
  }
  const gbox = el('div', 'guilds'), cbox = el('div', 'channels');
  wrap.append(el('h2', '', 'Servery'), gbox, cbox);
  try { guilds ??= await api('GET', '/api/discord/guilds'); } catch (e) { fail(e); return wrap; }
  gbox.append(...guilds.map((g) => {
    const b = el('button', 'guild', g.name);
    b.dataset.id = g.id;
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => showGuild(g.id, cbox);
    return b;
  }));
  if (openGuild) showGuild(openGuild, cbox);
  return wrap;
}

// ---------- Soundboard ----------
async function playSound(s, b) {
  b.classList.add('down');
  await tell('/api/discord/sound', { from: s.from, sound: s.id });
  b.classList.remove('down');
}
function soundBoard() {
  const from = el('div', 'guilds'), grid = el('div', 'sounds'), wrap = el('div', 'board', from, grid);
  const draw = () => {
    const sources = soundSources();
    if (!sources.some(([id]) => id === boardFrom)) boardFrom = sources.some(([id]) => id === dc.channel?.guildId) ? dc.channel.guildId : '0';
    from.replaceChildren(...sources.map(([id, name]) => {
      const b = el('button', 'guild', name);
      b.setAttribute('aria-pressed', id === boardFrom);
      b.onclick = () => { boardFrom = id; draw(); };
      return b;
    }));
    grid.replaceChildren(...sounds.filter((s) => s.from === boardFrom).map((s) => {
      const b = el('button', 'sound', soundFace(s), el('span', 'name', s.name));
      b.onclick = () => playSound(s, b);
      return b;
    }));
    grid.scrollTop = 0;
  };
  if (sounds) draw();
  const had = JSON.stringify(sounds);
  loadSounds().then(() => { if (JSON.stringify(sounds) !== had) draw(); }).catch(fail);
  return wrap;
}

// The camera and sharing need one more permission, which the user gives on the PC.
async function callKey(action) {
  if ((action === 'discordCamera' || action === 'discordShare') && !dc.extras) {
    if (dc.asking) return toast('Potvrď to na PC v okně Discordu.');
    if (await sure('Povolit kameru a sdílení?', 'Na PC vyskočí okno Discordu, kde to jednou potvrdíš.', 'Povolit')) tell('/api/discord/authorize', {});
    return;
  }
  if (action === 'discordShare' && !dc.sharing) return openShare();
  // One tap too many right after the start must not switch the sharing off.
  if (action === 'discordShare' && Date.now() - sharedAt < 3000) return;
  act(action);
}
let sharedAt = 0, starting = false;
function shareNote(text) { $('shareNote').textContent = text; $('shareNote').hidden = !text; }
async function openShare() {
  if (document.querySelector('dialog[open]')) return;
  const box = $('share'), list = $('shareList');
  starting = false;
  list.replaceChildren();
  shareNote('Načítám, co jde sdílet…');
  box.showModal();
  let r;
  try { r = await api('POST', '/api/discord/pick', {}); } catch (e) { box.close(); return fail(e); }
  if (r.sharing) { box.close(); return toast('Discord sdílí spuštěnou hru.'); }
  if (!box.open || !r.offer) return;
  shareNote('');
  list.replaceChildren(...r.offer.map((o) => {
    const look = el('span', 'look', svg(o.screen ? 'desktop' : 'window')), b = el('button', 'thing', look, el('span', 'name', o.name));
    const img = new Image();
    img.alt = '';
    img.onload = () => look.replaceChildren(img);
    img.src = `/api/discord/pick/look?id=${o.id}&t=${Date.now()}`;
    b.type = 'button';
    b.onclick = () => startShare(o, b);
    return b;
  }));
}
async function startShare(o, b) {
  if (starting) return;
  starting = true;
  $('share').classList.add('busy');
  b.classList.add('chosen');
  shareNote('Spouštím sdílení…');
  try {
    await api('POST', '/api/discord/pick/choose', { id: o.id });
    // The window stays for a moment, so that another tap does not land on what is under it.
    shareNote('Sdílíš.');
    await new Promise((r) => setTimeout(r, 1200));
  } catch (e) { fail(e); }
  starting = false;
  $('share').close();
}
leave.share = () => { if (!starting) $('share').close(); };
$('share').addEventListener('cancel', (e) => { if (starting) e.preventDefault(); });
$('share').addEventListener('close', () => {
  $('share').classList.remove('busy');
  $('shareList').replaceChildren();
  api('POST', '/api/discord/pick/close', {}).catch(() => {});
});

function setupForm() {
  const link = el('strong', '', 'discord.com/developers/applications');
  const steps = el('ol', 'steps',
    el('li', '', 'Na PC otevři ', link, ' a dej New Application. Název si zvol, třeba Dashboard.'),
    el('li', '', 'V části OAuth2 zapni Public Client, do Redirects přidej ', el('strong', '', 'http://localhost'), ' a ulož.'),
    el('li', '', 'V části General Information zkopíruj Application ID a vlož ho sem.'));
  const id = el('input');
  id.inputMode = 'numeric';
  id.autocomplete = 'off';
  id.placeholder = 'Application ID';
  id.setAttribute('aria-label', 'Application ID');
  id.value = dc.clientId || '';
  const go = el('button', 'solid', 'Propojit');
  go.type = 'submit';
  const form = el('form', 'inline', id, go);
  form.onsubmit = (ev) => { ev.preventDefault(); tell('/api/discord/setup', { clientId: id.value.trim() }); };
  const box = el('div', 'notice', el('h2', '', 'Propojit Discord'), steps, form);
  if (dc.error) box.append(el('p', 'error', dc.error));
  box.append(el('p', 'hint', `Pohodlnější je to udělat na PC na adrese http://localhost:${location.port}`));
  return box;
}

function notice(title, text, ...extra) {
  const box = el('div', 'notice', el('h2', '', title));
  if (text) box.append(el('p', '', text));
  if (dc.error) box.append(el('p', 'error', dc.error));
  box.append(...extra);
  return box;
}

let shown = '', changing = false;
async function paintPage() {
  if (where !== 'discord' || !config) return;
  const inCall = dc.status === 'ready' && dc.channel;
  if (!inCall) board = false;
  const view = changing && dc.status === 'authorize' ? 'setup' : dc.status !== 'ready' ? dc.status : inCall && !browsing ? 'call' : 'browse';
  // Which view this is, plus whatever it draws only once.
  const key = view + '|' + (view === 'call' ? dc.channel.id + board : view === 'browse' ? JSON.stringify([dc.recent, dc.channel?.id]) : dc.error);
  const box = $('discord');
  if (shown !== key) {
    shown = key;
    if (view === 'setup') box.replaceChildren(setupForm());
    else if (view === 'authorize') {
      const go = el('button', 'solid', 'Propojit');
      go.onclick = () => tell('/api/discord/authorize', {});
      const other = el('button', 'quiet', 'Změnit Application ID');
      other.onclick = () => { changing = true; paintPage(); };
      box.replaceChildren(notice('Propojit Discord', 'Na PC vyskočí okno Discordu, kde propojení potvrdíš.', el('div', 'row', go, other)));
    } else if (view === 'waiting') box.replaceChildren(notice('Potvrď to v Discordu', 'Na PC čeká okno s žádostí o přístup.'));
    else if (view === 'offline') box.replaceChildren(notice('Discord na PC neběží', 'Zapni ho a panel se připojí sám.'));
    else if (view === 'connecting') box.replaceChildren(notice('Připojuji se k Discordu', 'Může to trvat i půl minuty.'));
    else if (view === 'call') {
      const other = el('button', 'quiet', 'Jiný kanál');
      other.onclick = () => { browsing = true; paintPage(); };
      const keys = el('div', 'callkeys');
      for (const [action, label] of [['discordMute', 'Ztlumit se'], ['discordDeaf', 'Vypnout zvuk'], ['discordCamera', 'Kamera'], ['discordShare', 'Sdílet'], ['sounds', 'Zvuky'], ['discordLeave', 'Odejít']]) {
        const b = el('button', action === 'discordLeave' ? 'hang' : '', el('span', 'ico'), el('span', '', label));
        b.dataset.call = action;
        b.onclick = action === 'sounds' ? () => { board = !board; paintPage(); } : () => callKey(action);
        keys.append(b);
      }
      box.replaceChildren(
        el('header', 'head', el('h1', '', dc.channel.name), el('span', 'soft', dc.channel.guild), el('span', 'grow'), other),
        board ? soundBoard() : el('div', 'people'), keys);
    } else {
      const b = await browser();
      if (shown !== key) return;
      if (inCall) {
        const back = el('button', 'quiet', 'Zpět do hovoru');
        back.onclick = () => { browsing = false; paintPage(); };
        b.prepend(el('div', 'row end', back));
      }
      box.replaceChildren(b);
    }
  }
  const open = box.querySelector('.browser');
  if (open) watchCrowd(open);
  const list = box.querySelector('.people');
  if (list) people(list, personTile);
  for (const b of box.querySelectorAll('[data-call]')) {
    const a = b.dataset.call;
    const off = a === 'discordMute' ? dc.mute : a === 'discordDeaf' && dc.deaf;
    const on = { discordCamera: dc.camera, discordShare: dc.sharing, sounds: board }[a];
    b.classList.toggle('off', !!off);
    b.classList.toggle('on', !!on);
    if (on !== undefined) b.setAttribute('aria-pressed', !!on);
    setIcon(b.firstChild, { discordMute: off ? 'micOff' : 'mic', discordDeaf: off ? 'phonesOff' : 'phones', discordCamera: 'camera', discordShare: 'share', sounds: 'horn', discordLeave: 'leave' }[a]);
  }
}

let told = '';
function paintDiscord() {
  if (!dc.sharing) sharedAt = 0; else sharedAt ||= Date.now();
  // Chosen on the PC meanwhile.
  if (dc.sharing && $('share').open && !starting) { $('share').close(); toast('Sdílíš.'); }
  // The panel stays linked when only the camera and sharing were refused, so the reason is just a short message.
  const word = dc.status !== 'ready' ? '' : dc.asking ? 'Potvrď to na PC v okně Discordu.' : dc.error || '';
  if (word && word !== told && where === 'discord') toast(word);
  told = word;
  if (dc.status !== 'authorize') changing = false;
  if (dc.status !== 'ready') guilds = null;
  if (!dc.channel) browsing = false;
  const on = dc.status === 'ready' && !!dc.channel;
  $('voice').hidden = !on;
  $('v-home').classList.toggle('crowd', on && dc.channel.members.length > 4);
  badge('discord', on);
  if (on) {
    $('voiceName').textContent = dc.channel.name;
    $('voiceGuild').textContent = dc.channel.guild;
    people($('voiceFaces'), mate);
    $('dMute').classList.toggle('off', dc.mute);
    setIcon($('dMute'), dc.mute ? 'micOff' : 'mic');
    $('dDeaf').classList.toggle('off', dc.deaf);
    setIcon($('dDeaf'), dc.deaf ? 'phonesOff' : 'phones');
  }
  const m = talkingTo && dc.channel?.members.find((x) => x.id === talkingTo);
  if ($('person').open && !m) $('person').close();
  else if (m && !personVol.held && sendPerson.quiet()) paintPerson(m);
  paintPage();
  paintKeys();
}

// ---------- Wiring ----------
const sendPerson = pump((v) => api('POST', '/api/discord/user', { user: talkingTo, volume: v }));
const personVol = slider($('personVol'), { max: 200, step: 5, onInput: (v) => { $('personNum').textContent = v + ' %'; sendPerson(v); } });
function initDiscord() {
  $('voiceOpen').onclick = () => go('discord');
  $('personMute').onclick = () => {
    const m = dc.channel?.members.find((x) => x.id === talkingTo);
    if (m) tell('/api/discord/user', { user: m.id, silenced: !m.silenced });
  };
  $('person').addEventListener('close', () => { talkingTo = null; });
}
