'use strict';
// Installed apps and every picture the panel shows: icons, covers of games, own pictures, faces from Discord.
const fs = require('node:fs');
const path = require('node:path');
const { hash } = require('./util.js');
const { IMAGE_ID } = require('./config.js');

// The name of an own picture comes from its content. Anything else than a picture has none.
function nameOf(data) {
  const type = data[0] === 0x89 && data.toString('latin1', 1, 4) === 'PNG' ? 'png'
    : data[0] === 0xFF && data[1] === 0xD8 ? 'jpg' : data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : null;
  return type && `${hash(data).slice(0, 16)}.${type}`;
}

function createPictures({ ask, folder }) {
  fs.mkdirSync(folder, { recursive: true });

  let apps = [];
  async function loadApps() {
    const list = await ask('apps', {}, 40000), seen = new Set();
    apps = list.filter((a) => a.id && !a.id.includes('"') && !seen.has(a.id) && seen.add(a.id))
      .sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    return apps;
  }

  const icons = new Map();
  function icon(appId, how = 'icon') {
    if (!icons.has(appId)) {
      const p = ask(how, how === 'icon' ? { appId } : { path: appId }).then((b64) => Buffer.from(b64, 'base64'));
      p.catch(() => icons.delete(appId));
      icons.set(appId, p);
    }
    return icons.get(appId);
  }

  // Steam keeps the covers of all games of the account on the disk.
  let steamDir = null;
  const steam = () => (steamDir ??= ask('steam').catch(() => { steamDir = null; return ''; }));
  const gameOf = (appId) => /^steam:\/\/rungameid\/(\d{1,10})$/.exec(appId)?.[1];
  async function cover(appId) {
    const game = gameOf(appId);
    if (!game) return null;
    const dir = path.join(await steam(), 'appcache', 'librarycache', game);
    const files = (await fs.promises.readdir(dir, { recursive: true }).catch(() => []))
      .filter((f) => /(^|[\\/])library_(600x900|capsule)\.jpg$/.test(f)).map((f) => path.join(dir, f));
    // An updated cover lands in a new folder beside the old one.
    const newest = files.map((f) => ({ f, at: fs.statSync(f).mtimeMs })).sort((a, b) => b.at - a.at)[0];
    return newest ? fs.promises.readFile(newest.f) : null;
  }

  // Where a game is installed. It may be on any drive Steam uses, and it may not be installed at all.
  const folders = new Map();
  async function gameFolder(appId) {
    const game = gameOf(appId), kept = folders.get(game);
    if (kept && (kept.dir || Date.now() - kept.at < 60000)) return kept.dir;
    const read = (...f) => fs.promises.readFile(path.join(...f), 'utf8').catch(() => '');
    let dir = '';
    for (const [, lib] of (await read(await steam(), 'steamapps', 'libraryfolders.vdf')).matchAll(/"path"\s+"((?:[^"\\]|\\.)*)"/g)) {
      const apps = path.join(lib.replace(/\\(.)/g, '$1'), 'steamapps'), name = /"installdir"\s+"([^"]+)"/.exec(await read(apps, `appmanifest_${game}.acf`))?.[1];
      if (name) dir = path.join(apps, 'common', name);
    }
    folders.set(game, { dir, at: Date.now() });
    return dir;
  }

  // Faces and emojis are kept in memory, so Discord is asked for each only once.
  const fromDiscord = new Map();
  function discordPic(key) {
    if (!fromDiscord.has(key)) {
      if (fromDiscord.size >= 400) fromDiscord.delete(fromDiscord.keys().next().value);
      const p = fetch('https://cdn.discordapp.com/' + key, { signal: AbortSignal.timeout(10000) }).then(async (r) => {
        if (!r.ok) throw new Error('Bez obrázku.');
        return Buffer.from(await r.arrayBuffer());
      });
      p.catch(() => fromDiscord.delete(key));
      fromDiscord.set(key, p);
    }
    return fromDiscord.get(key);
  }

  return {
    loadApps,
    knownApp: (id) => apps.some((a) => a.id === id),
    icon,
    cover,
    gameFolder,
    discordPic,
    nameOf,
    saveImage(data) {
      const id = nameOf(data);
      if (!id) throw new Error('Tohle není obrázek PNG, JPEG ani WebP.');
      fs.writeFileSync(path.join(folder, id), data);
      return id;
    },
    image(id) {
      const file = path.join(folder, id);
      return IMAGE_ID.test(id) && fs.existsSync(file) ? fs.readFileSync(file) : null;
    },
    // Unused pictures go away at the next start, not at once: the editor can still take a change back.
    // `aside` is the text of damaged layouts: what they mention stays too.
    dropUnused(config, aside = '') {
      const used = new Set(config.pages.flatMap((p) => p.buttons).map((b) => b.image));
      for (const f of fs.readdirSync(folder)) if (IMAGE_ID.test(f) && !used.has(f) && !aside.includes(f)) fs.rmSync(path.join(folder, f), { force: true });
    },
  };
}

module.exports = { createPictures };
