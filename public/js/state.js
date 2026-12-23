// What the page knows right now. All modules read it here; when something in it changes, they hear about it by name.
export const S = {
  config: null, rev: '', settings: null,
  live: {},                                   // the last state of the PC
  dc: { status: 'offline', recent: [] },      // the last state of Discord
  where: 'home', page: 0, editing: false,
};

const ears = new Map();
export function on(name, fn) { ears.set(name, [...(ears.get(name) || []), fn]); }
export function emit(name, ...args) { for (const fn of ears.get(name) || []) fn(...args); }

// Inside the editor on the PC the panel is only a live preview: choosing and dragging work, pressing does not.
export const studio = parent !== window && new URLSearchParams(location.search).has('studio');
export const tellEditor = (msg) => parent.postMessage(msg, location.origin);
