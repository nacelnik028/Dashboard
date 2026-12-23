// The order of what the mouse on the PC should do. Everything goes one by one, so a release never overtakes its press,
// and movement adds up while the previous piece is on its way. While a button is held, the PC keeps hearing about it:
// when the Wi-Fi drops, the PC stops hearing and lets the button go by itself.
const still = () => ({ dx: 0, dy: 0, wheel: 0, hwheel: 0 });

export function createPointer(send, onError, beat = 500) {
  const todo = [], holding = new Set();
  let sum = still(), busy = false, heart = null;

  // Whole pixels go now, the rest waits for the next movement.
  function moved() {
    const out = {};
    for (const k in sum) { out[k] = Math.trunc(sum[k]); sum[k] -= out[k]; }
    return Object.values(out).some(Boolean) ? out : null;
  }
  async function run(next) {
    if (busy) return;
    busy = true;
    try { while ((next = todo.shift() || moved() || next)) { await send({ ...next, holding: [...holding] }); next = null; } }
    catch (e) { todo.length = 0; sum = still(); onError(e); } finally { busy = false; }
  }
  function add(button, what) {
    const before = moved();
    if (before) todo.push(before);
    todo.push({ button, what });
    run();
  }
  return {
    move(by) { for (const k in by) sum[k] += by[k]; run(); },
    click(button) { add(button, 3); },
    down(button) { holding.add(button); heart ??= setInterval(() => run({}), beat); add(button, 1); },
    up(button) { holding.delete(button); if (!holding.size) { clearInterval(heart); heart = null; } add(button, 2); },
  };
}
