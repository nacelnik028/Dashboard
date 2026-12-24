'use strict';
// One file with everything the user has made: the layout, the settings and own pictures.
// Pairing, the keys and the sign-in to Discord stay out of it on purpose, so a lost backup lets nobody in.
const { cleanConfig } = require('./config.js');
const { cleanSettings } = require('./settings.js');
const { problem } = require('./util.js');

const KIND = 'panel-pro-tablet', VERSION = 1;
const isObject = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const need = (test, message) => { if (!test) throw problem(400, message); };

function makeBackup({ config, settings, pictures }) {
  const images = {};
  for (const { image } of config.get().pages.flatMap((p) => p.buttons)) {
    const data = image && pictures.image(image);
    if (data) images[image] = data.toString('base64');
  }
  return { kind: KIND, version: VERSION, saved: new Date().toISOString(), config: config.get(), settings: settings.get(), images };
}

// Everything is checked before anything is written, so a damaged file changes nothing.
function restoreBackup(b, { config, settings, pictures }) {
  need(b.kind === KIND, 'Tohle není záloha panelu.');
  need(b.version === VERSION, 'Zálohu udělala novější verze panelu. Nejdřív aktualizuj panel.');
  need(isObject(b.config) && isObject(b.settings) && isObject(b.images), 'Záloha je poškozená.');
  const layout = cleanConfig(b.config), images = Object.entries(b.images).map(([id, text]) => {
    const data = Buffer.from(typeof text === 'string' ? text : '', 'base64');
    // A picture is named after what is in it, so damage shows.
    need(pictures.nameOf(data) === id, 'V záloze je poškozený obrázek.');
    return data;
  });
  images.forEach(pictures.saveImage);
  const view = config.save(layout, config.rev());
  return { ...view, settings: settings.change(cleanSettings(b.settings)) };
}

module.exports = { makeBackup, restoreBackup };
