'use strict';
// Notifications in the Windows action centre. Kept only in memory; the tablet gets what the settings allow and nothing more.
function createNotices({ ask, settings, onChange }) {
  let notices = null, access = true, busy = false, sent = '';

  function view() {
    const { notify, muted } = settings();
    if (notify === 'off' || !notices) return { access, list: [] };
    const quiet = new Set(muted.map((a) => a.id));
    return { access, list: [...notices.values()].filter((n) => !quiet.has(n.app)).sort((a, b) => b.at - a.at).slice(0, 40)
      .map((n) => (notify === 'name' ? { ...n, title: '', text: '' } : n)) };
  }
  function publish(fresh = []) {
    const now = view(), key = JSON.stringify(now);
    if (key === sent) return;
    sent = key;
    onChange({ ...now, fresh: now.list.map((n) => n.id).filter((id) => fresh.includes(id)) });
  }
  async function check() {
    if (busy || settings().notify === 'off') return;
    busy = true;
    try {
      const r = await ask('notices', { all: !notices });
      const first = !notices, here = new Set(r.ids);
      access = r.access;
      notices ??= new Map();
      const fresh = r.fresh.filter((n) => !notices.has(n.id));
      for (const n of fresh) {
        const [title = '', ...rest] = n.texts;
        notices.set(n.id, { id: n.id, app: n.app, name: n.name || 'Windows', title: title.slice(0, 200), text: rest.join('\n').slice(0, 600), at: n.at });
      }
      for (const id of notices.keys()) if (!here.has(id)) notices.delete(id);
      // What was waiting on the PC before the start is not news.
      publish(first ? [] : fresh.map((n) => n.id));
    } catch { /* the helper restarts by itself; try again in a second */ } finally { busy = false; }
  }
  return {
    check,
    view,
    async settingsChanged() {
      if (settings().notify === 'off') notices = null; else await check();
      publish();
    },
    access: () => access,
    apps() {
      const all = new Map(settings().muted.map((a) => [a.id, a.name]));
      for (const n of notices?.values() ?? []) if (n.app) all.set(n.app, n.name);
      return [...all].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
    },
  };
}

module.exports = { createNotices };
