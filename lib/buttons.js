'use strict';
// What happens when a button is pressed.
const { VK, parseKeys } = require('./config.js');
const { wait } = require('./util.js');

function createButtons({ ask, discord, pictures, config, windows }) {
  const keys = (...vks) => () => ask('keys', { vks });
  const ACTIONS = {
    playpause: keys(0xB3), next: keys(0xB0), prev: keys(0xB1), volup: keys(0xAF), voldown: keys(0xAE),
    mute: () => ask('mute'),
    mic: () => ask('mic'),
    snip: keys(VK.win, VK.shift, VK.s),
    desktop: keys(VK.win, VK.d),
    taskmgr: keys(VK.ctrl, VK.shift, VK.esc),
    screenshot: keys(VK.win, VK.printscreen),
    record: keys(VK.win, VK.alt, VK.r),
    taskview: keys(VK.win, VK.tab),
    lock: () => ask('lock'),
    screenoff: () => ask('screenoff'),
    // The PC falls asleep inside this call, so nobody waits for its answer.
    sleep: async () => { ask('sleep').catch(() => {}); },
    // Without a delay Windows does not force programs to close, so unsaved work can still stop it.
    restart: () => ask('power', { flags: '/r /t 0' }),
    shutdown: () => ask('power', { flags: '/s /t 0' }),
    discordMute: () => discord.toggleMute(),
    discordDeaf: () => discord.toggleDeaf(),
    discordLeave: () => discord.leave(),
    discordCamera: () => discord.toggleCamera(),
    // Only switches it off. Switched on this way, Discord would share a running game without asking.
    discordShare: () => {
      if (!discord.snapshot().sharing) throw new Error('Co sdílet, vybereš ťuknutím na Sdílet.');
      return discord.toggleShare();
    },
  };

  const PRESS = {
    text: (b) => ask('type', { text: b.text }, 30000),
    series: (b) => runSeries(b.steps),
    action: (b) => ACTIONS[b.action](),
    keys: (b) => ask('keys', { vks: parseKeys(b.keys) }),
    url: (b) => ask('open', { target: b.url }),
    voice: (b) => discord.join(b.channel),
    sound: (b) => discord.play(b.from, b.sound),
    // A program that is open already comes to the front; with `new` it starts once more.
    async app(b, how) {
      if (how === 'close') return windows.close(b);
      if (how !== 'new' && await windows.front(b)) return true;
      // Installed since the start, or Windows did not give the list then.
      if (!pictures.knownApp(b.appId)) await pictures.loadApps().catch(() => {});
      if (!pictures.knownApp(b.appId)) throw new Error('app-missing');
      return b.appId.includes('://') ? ask('open', { target: b.appId }) : ask('app', { appId: b.appId });
    },
  };
  async function press(b, how) { return PRESS[b.type](b, how); }
  async function runSeries(steps) {
    for (const s of steps) {
      if (s.wait) { await wait(s.wait * 1000); continue; }
      const b = config.find(s.button);
      if (b && b.type !== 'series') { await press(b); await wait(250); }
    }
  }
  return { press, ACTIONS, act: async (id) => ACTIONS[id]() };
}

module.exports = { createButtons };
