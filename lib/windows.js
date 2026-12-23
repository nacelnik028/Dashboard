'use strict';
// Which programs with a button have a window open. The helper only lists the windows; whose they are is decided here.
const EXPLORER = 'microsoft.windows.explorer';
const lower = (s) => String(s || '').toLowerCase(), plain = (s) => lower(s).replaceAll('/', '\\');
const isGame = (appId) => appId.startsWith('steam://');

// `app` is what a button starts: its id, its program with arguments, and for a game from Steam the folder it is installed in.
function belongs(w, app, known) {
  const id = lower(w.id), own = lower(app.appId), file = plain(w.path), program = plain(app.path);
  if (id && id === own) return true;
  if (!file || (id && known(w.id))) return false;
  if (isGame(own)) return !!app.folder && file.startsWith(plain(app.folder) + '\\');
  if (own === EXPLORER) return file.endsWith('\\explorer.exe');
  // One program with arguments may stand for many things: a web page, a script, a game of a launcher.
  if (!program || app.args) return false;
  // Discord and others like it run from a folder of their current version, beside the program that starts them.
  if (file === program || file.replace(/\\app-[\d.]+\\(?=[^\\]+$)/, '\\') === program) return true;
  return program.endsWith('\\steam.exe') && file.endsWith('\\steamwebhelper.exe') && file.startsWith(program.slice(0, -'steam.exe'.length));
}

function createWindows({ ask, pictures, config }) {
  let running = [], busy = false;
  const list = async () => JSON.parse(await ask('windows'));

  const targets = new Map();
  async function target(appId) {
    if (isGame(appId)) return { appId, folder: await pictures.gameFolder(appId) };
    if (!targets.has(appId)) targets.set(appId, { appId, ...await ask('target', { appId }) });
    return targets.get(appId);
  }
  async function of(b, open) {
    const app = await target(b.appId);
    return open.filter((w) => belongs(w, app, (id) => id !== b.appId && pictures.knownApp(id)));
  }
  return {
    running: () => running,
    async check() {
      if (busy) return;
      busy = true;
      try {
        const open = await list(), now = [];
        for (const b of config.get().pages.flatMap((p) => p.buttons)) if (b.type === 'app' && (await of(b, open).catch(() => [])).length) now.push(b.id);
        running = now;
      } catch { /* the next round tries again */ } finally { busy = false; }
    },
    // The windows are read again for every press, so nothing is done to one that has been gone for a while.
    async front(b) {
      const [w] = await list().then((open) => of(b, open)).catch(() => []);
      if (w && !await ask('front', { handle: w.handle })) throw new Error('front-failed');
      return !!w;
    },
    async close(b) {
      const mine = await of(b, await list());
      if (!mine.length) throw new Error('not-running');
      if (!await ask('close', { handles: mine.map((w) => w.handle) })) throw new Error('close-failed');
    },
  };
}

module.exports = { belongs, createWindows };
