// A list that is put in order by hand.
import { el, svg } from './dom.js';

// Rows that are on come first and in order; the switched off ones wait below.
export function sortlist(box, names, on, save) {
  const order = () => [...box.children].filter((li) => li.querySelector('.switch').getAttribute('aria-checked') === 'true').map((li) => li.dataset.id);
  box.replaceChildren(...[...on, ...Object.keys(names).filter((id) => !on.includes(id))].map((id) => {
    const [name, icon, note] = names[id], used = on.includes(id);
    const grip = el('button', 'grip', svg('grip')), sw = el('button', 'switch');
    grip.setAttribute('aria-label', `Přesunout: ${name}. Šipkami nahoru a dolů.`);
    sw.setAttribute('role', 'switch');
    sw.setAttribute('aria-checked', used);
    sw.setAttribute('aria-label', name);
    sw.onclick = () => { sw.setAttribute('aria-checked', !used); save(order()); };
    const li = el('li', used ? '' : 'off', grip, el('span', 'sign', svg(icon)), el('span', 'what2', el('b', '', name), ...(note ? [el('small', '', note)] : [])), sw);
    li.dataset.id = id;
    const swap = (to, after) => {
      const top = to.offsetTop;
      // The neighbour moves, never the held row: taking it out of the page would let go of the pointer.
      li[after ? 'before' : 'after'](to);
      to.animate([{ transform: `translateY(${top - to.offsetTop}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
    };
    let start = null;
    grip.onpointerdown = (e) => { if (e.button) return; grip.setPointerCapture(e.pointerId); start = order().join(); li.classList.add('held'); };
    grip.onpointermove = (e) => {
      if (start === null) return;
      const y = e.clientY - box.getBoundingClientRect().top + box.firstChild.offsetTop, middle = (x) => x.offsetTop + x.offsetHeight / 2;
      for (let up; (up = li.previousElementSibling) && y < middle(up);) swap(up, false);
      for (let down; (down = li.nextElementSibling) && !down.classList.contains('off') && y > middle(down);) swap(down, true);
    };
    grip.onpointerup = grip.onpointercancel = () => { if (start === null) return; li.classList.remove('held'); const now = order(); if (now.join() !== start) save(now); start = null; };
    grip.onkeydown = (e) => {
      const to = e.key === 'ArrowUp' ? li.previousElementSibling : e.key === 'ArrowDown' ? li.nextElementSibling : null;
      if (!to || to.classList.contains('off')) return;
      e.preventDefault();
      swap(to, e.key === 'ArrowDown');
      save(order(), true);
    };
    return li;
  }));
}
