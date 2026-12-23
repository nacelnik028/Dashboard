// Changing the buttons and settings. The tablet and the editor on the PC may do it at the same moment, so a change is a function:
// when another device was faster, the PC refuses the old version and the function is simply run again on the new one.
import { S } from './state.js';
import { api } from './ui.js';

export function takeConfig({ config, rev }) {
  // The page in front stays in front even when the others around it have moved.
  const id = S.config?.pages[S.page]?.id, at = config.pages.findIndex((p) => p.id === id);
  S.config = config;
  S.rev = rev;
  S.page = at >= 0 ? at : Math.min(S.page, config.pages.length - 1);
}
export async function loadConfig() { takeConfig(await api('GET', '/api/config')); }

// `edit` gets a copy to work on; returning false means there is nothing to change. Resolves with the previous version, or null.
export async function changeConfig(edit) {
  for (let tries = 0; ; tries++) {
    const before = S.config, next = structuredClone(before);
    if (edit(next) === false) return null;
    try {
      takeConfig(await api('PUT', '/api/config', { rev: S.rev, config: next }));
      return before;
    } catch (e) {
      if (e.status !== 409 || !e.data.config || tries >= 5) throw e;
      takeConfig(e.data);
    }
  }
}

// ---------- Finding things by their id ----------
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(16).padStart(2, '0')).join('');
export const findButton = (id, c = S.config) => c.pages.flatMap((p) => p.buttons).find((b) => b.id === id);
export const findPage = (id, c = S.config) => c.pages.find((p) => p.id === id);
export function placeOf(c, id) {
  for (const p of c.pages) { const i = p.buttons.findIndex((b) => b.id === id); if (i >= 0) return { list: p.buttons, i, page: p }; }
  return null;
}

// ---------- Changes used in more places ----------
export function putButton(c, b, pageId) {
  const at = b.id && placeOf(c, b.id);
  if (at) at.list[at.i] = b; else (findPage(pageId, c) || c.pages[0]).buttons.push(b);
}
export function moveButton(c, id, pageId, beforeId) {
  const at = placeOf(c, id), page = findPage(pageId, c);
  if (!at || !page || (at.page === page && (at.list[at.i + 1]?.id ?? null) === beforeId)) return false;
  const [b] = at.list.splice(at.i, 1), to = beforeId ? page.buttons.findIndex((x) => x.id === beforeId) : -1;
  page.buttons.splice(to < 0 ? page.buttons.length : to, 0, b);
}
// Removing gives back a function that returns the thing to its place, whatever has changed around it since.
export async function removeButton(id) {
  let was;
  await changeConfig((c) => {
    const at = placeOf(c, id);
    if (!at) return false;
    was = { b: at.list[at.i], i: at.i, page: at.page.id };
    at.list.splice(at.i, 1);
  });
  return was && (() => changeConfig((c) => { if (findButton(id, c)) return false; (findPage(was.page, c) || c.pages[0]).buttons.splice(was.i, 0, was.b); }));
}
export async function removePage(id) {
  let was;
  await changeConfig((c) => {
    const i = c.pages.findIndex((p) => p.id === id);
    if (i < 0 || c.pages.length < 2) return false;
    was = { i, p: c.pages[i] };
    c.pages.splice(i, 1);
  });
  return was && (() => changeConfig((c) => { if (findPage(id, c)) return false; c.pages.splice(was.i, 0, was.p); }));
}

// ---------- Settings ----------
// Only the changed keys are sent. Resolves with their previous values.
export async function changeSettings(patch) {
  const before = Object.fromEntries(Object.keys(patch).map((k) => [k, S.settings[k]]));
  S.settings = await api('PUT', '/api/settings', patch);
  return before;
}
