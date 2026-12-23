'use strict';
// Finds its way in Discord's window. helper.ps1 only lists the controls there and presses the one it is told to;
// which one that is gets decided here, where it can be tested without Discord.
//
// The names Discord gives to its controls are in discord-ui.json. When an update changes them, the choice of what to share
// is still recognised by its shape. The button that opens it is not: next to it is the camera, so a guess is out of question.
const fs = require('node:fs');
const path = require('node:path');

// Read every time, so a corrected file works at once.
const readRules = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'discord-ui.json'), 'utf8'));

const has = (c, starts) => c.class.split(' ').some((name) => starts.some((s) => name.startsWith(s)));
const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const near = (a, b, by) => Math.abs(a - b) <= by;
const across = (list) => list.slice().sort((a, b) => a.x - b.x);

// The button that starts sharing, or null when nothing there surely is it.
function shareButton(controls, rules) {
  const names = rules.shareNames.map(plain);
  const called = controls.filter((c) => c.kind === 'button' && c.enabled && names.includes(plain(c.name)));
  if (called.length) return called[0];
  // The call buttons stand in one row: camera, sharing, activities, sounds. Sharing is the second one and the only one that is not stretched.
  const row = across(controls.filter((c) => has(c, rules.callButton)));
  const narrow = row.filter((c) => !has(c, rules.wideCallButton));
  const fits = row.length >= 2 && row.length <= 4 && row.every((c) => near(c.y, row[0].y, 5)) && narrow.length === 1 && narrow[0] === row[1] && row[1].enabled;
  return fits ? row[1] : null;
}

// While somebody else's stream is being watched, the button opens a small menu first.
const shareMenu = (controls, rules) => controls.find((c) => rules.shareMenu.includes(c.id)) || null;

// The choice has tabs (programs, screens, devices) and one button for each thing to share.
function choice(controls, windows, rules) {
  let tabs = across(controls.filter((c) => has(c, rules.tab)));
  let things = controls.filter((c) => has(c, rules.thing));
  if (tabs.length < 2) {
    if (!things.length) return byShape(controls, windows, rules);
    tabs = tabsAbove(controls, things);
  } else if (!things.length) things = grid(controls, tabs);
  return tabs.length > 1 ? view(tabs, things, rules) : null;
}
function view(tabs, things, rules) {
  const marked = tabs.findIndex((t) => has(t, rules.openTab));
  return { tab: marked >= 0 ? marked : tabs.findIndex((t) => t.selected), tabs, things };
}

// Two or three tabs beside each other, all of one height.
function tabRows(controls) {
  const rows = [];
  for (const c of across(controls.filter((x) => x.kind === 'tab'))) {
    const row = rows.find((r) => near(r[0].y, c.y, 3) && near(r[0].h, c.h, 3));
    if (row) row.push(c); else rows.push([c]);
  }
  return rows.filter((r) => r.length >= 2 && r.length <= 3);
}
// Previews under the tabs: named, larger than any usual button and all of one width.
function grid(controls, tabs) {
  const under = controls.filter((c) => c.kind === 'button' && c.name.trim() && c.y >= tabs[0].y + tabs[0].h && c.w >= 120 && c.h >= 80);
  return under.filter((c) => near(c.w, under[0].w, 4));
}
const tabsAbove = (controls, things) => tabRows(controls).find((r) => r[0].y + r[0].h <= Math.min(...things.map((t) => t.y))) || [];
// Only by shape something else could be mistaken for the choice, so at least one preview has to carry the name of an open window.
function byShape(controls, windows, rules) {
  const titles = new Set(windows.map((w) => w.title.trim()));
  for (const tabs of tabRows(controls)) {
    const things = grid(controls, tabs);
    if (things.some((t) => titles.has(t.name.trim()))) return view(tabs, things, rules);
  }
  return null;
}

// A click here lands beside the choice and closes it.
const beside = ({ tabs }) => ({ x: Math.max(4, Math.round(tabs[0].x / 3)), y: Math.round(tabs[0].y + tabs[0].h / 2) });

// What the window looked like when nothing in it was recognised. Names may be private, so only whether there is one.
const describe = (controls) => controls.map(({ name, ...c }) => ({ ...c, named: !!name.trim() }));

module.exports = { readRules, shareButton, shareMenu, choice, beside, describe };
