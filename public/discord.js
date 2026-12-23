'use strict';
// Discord page, call strip in the side panel and channel picker. Shares helpers with core.js and app.js.
let dc = { status: 'offline', recent: [] };
let stream = null, browsing = false, guilds = null, openGuild = '', talkingTo = null;

function listen() {
  stream?.close();
  stream = new EventSource('/api/events');
  stream.addEventListener('discord', (e) => { dc = JSON.parse(e.data); paintDiscord(); });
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
  b.onclick = async () => {
    b.classList.add('down');
    if (await tell('/api/discord/join', { channel: c.id })) { browsing = false; paintDiscord(); }
    b.classList.remove('down');
  };
  return b;
}

async function showGuild(id, box) {
  openGuild = id;
  for (const g of box.parentNode.querySelectorAll('.guild')) g.setAttribute('aria-pressed', g.dataset.id === id);
  try {
    const list = await api('GET', '/api/discord/channels?guild=' + id);
    if (openGuild !== id) return;
    box.replaceChildren(...list.map((c) => channelButton(c)));
    if (!list.length) box.textContent = 'Server nemá žádný hlasový kanál.';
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
  const view = changing && dc.status === 'authorize' ? 'setup' : dc.status !== 'ready' ? dc.status : inCall && !browsing ? 'call' : 'browse';
  // Which view this is, plus whatever it draws only once.
  const key = view + '|' + (view === 'call' ? dc.channel.id : view === 'browse' ? JSON.stringify([dc.recent, dc.channel?.id]) : dc.error);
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
    else if (view === 'connecting') box.replaceChildren(notice('Připojuji se k Discordu', ''));
    else if (view === 'call') {
      const other = el('button', 'quiet', 'Jiný kanál');
      other.onclick = () => { browsing = true; paintPage(); };
      const keys = el('div', 'callkeys');
      for (const [action, label] of [['discordMute', 'Ztlumit se'], ['discordDeaf', 'Vypnout zvuk'], ['discordLeave', 'Odejít']]) {
        const b = el('button', action === 'discordLeave' ? 'hang' : '', el('span', 'ico'), el('span', '', label));
        b.dataset.call = action;
        b.onclick = () => act(action);
        keys.append(b);
      }
      box.replaceChildren(
        el('header', 'head', el('h1', '', dc.channel.name), el('span', 'soft', dc.channel.guild), el('span', 'grow'), other),
        el('div', 'people'), keys);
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
  const list = box.querySelector('.people');
  if (list) people(list, personTile);
  for (const b of box.querySelectorAll('[data-call]')) {
    const off = b.dataset.call === 'discordMute' ? dc.mute : b.dataset.call === 'discordDeaf' && dc.deaf;
    b.classList.toggle('off', !!off);
    setIcon(b.firstChild, b.dataset.call === 'discordLeave' ? 'leave' : b.dataset.call === 'discordMute' ? (off ? 'micOff' : 'mic') : off ? 'phonesOff' : 'phones');
  }
}

function paintDiscord() {
  if (dc.status !== 'authorize') changing = false;
  if (dc.status !== 'ready') guilds = null;
  if (!dc.channel) browsing = false;
  const on = dc.status === 'ready' && !!dc.channel;
  $('voice').hidden = !on;
  $('v-home').classList.toggle('incall', on);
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

// ---------- Channel choice in the button editor ----------
async function fillChannels(select, guild, chosen) {
  select.replaceChildren();
  if (!guild) return;
  const list = await api('GET', '/api/discord/channels?guild=' + guild);
  select.append(...list.map((c) => new Option(c.name, c.id, false, c.id === chosen)));
}
async function showVoiceFields(b) {
  const ready = dc.status === 'ready';
  $('fVoiceOff').hidden = ready;
  $('fVoice').hidden = !ready;
  if (!ready) return;
  try {
    guilds ??= await api('GET', '/api/discord/guilds');
    const g = $('fGuild');
    g.replaceChildren(...guilds.map((x) => new Option(x.name, x.id, false, x.id === b?.guild)));
    await fillChannels($('fChannel'), g.value, b?.channel);
  } catch (e) { $('editError').textContent = e.message; }
}

// ---------- Wiring ----------
const sendPerson = pump((v) => api('POST', '/api/discord/user', { user: talkingTo, volume: v }));
const personVol = slider($('personVol'), { max: 200, step: 5, onInput: (v) => { $('personNum').textContent = v + ' %'; sendPerson(v); } });
function initDiscord() {
  $('voiceOpen').onclick = () => go('discord');
  $('fGuild').onchange = () => fillChannels($('fChannel'), $('fGuild').value).catch(fail);
  $('personMute').onclick = () => {
    const m = dc.channel?.members.find((x) => x.id === talkingTo);
    if (m) tell('/api/discord/user', { user: m.id, silenced: !m.silenced });
  };
  $('personClose').onclick = () => $('person').close();
  $('person').addEventListener('close', () => { talkingTo = null; });
}
