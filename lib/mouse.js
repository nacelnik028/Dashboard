'use strict';
// The touchpad. A press and its release come as two requests, and when the tablet drops out in between,
// the button must not stay down on the PC. So a held button has to be confirmed all the time, or it is let go.
const { clamp } = require('./util.js');

function createMouse(ask, patience = 2000) {
  const held = new Map(); // button -> { device, timer }
  const send = (m) => ask('mouse', { dx: 0, dy: 0, wheel: 0, hwheel: 0, button: 0, what: 0, ...m });
  function forget(button) {
    const h = held.get(button);
    if (!h) return false;
    clearTimeout(h.timer);
    held.delete(button);
    return true;
  }
  const letGo = (button) => (forget(button) ? send({ button, what: 2 }).catch(() => {}) : null);
  function hold(button, device) {
    clearTimeout(held.get(button)?.timer);
    held.set(button, { device, timer: setTimeout(() => letGo(button), patience) });
  }
  return {
    async act(body, device) {
      const int = (v, max) => clamp(Math.round(Number(v) || 0), -max, max);
      const button = [0, 1, 2].includes(body.button) ? body.button : 0, what = [1, 2, 3].includes(body.what) ? body.what : 0;
      for (const b of Array.isArray(body.holding) ? body.holding : []) if (held.get(b)?.device === device) hold(b, device);
      const move = { dx: int(body.dx, 4000), dy: int(body.dy, 4000), wheel: int(body.wheel, 6000), hwheel: int(body.hwheel, 6000) };
      if (what === 1) hold(button, device);
      // A button that has been let go already may be held by the real mouse now.
      const late = what === 2 && !forget(button);
      if (Object.values(move).some(Boolean) || (what && !late)) await send({ ...move, button, what: late ? 0 : what });
    },
    releaseAll: (device) => Promise.all([...held].filter(([, h]) => device === undefined || h.device === device).map(([b]) => letGo(b))),
  };
}

module.exports = { createMouse };
