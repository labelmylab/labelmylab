// The "Edit layout" toggle and the build bar (a sim-style catalog along the bottom of the screen).
// Edit mode is off by default and unavailable to read-only users.
import { el } from './dom.js';
import { CATALOG } from '../catalog/catalog.js';

export function mountEditBar(root, { sync, onMode, onPick }) {
  let on = false;
  let category = null;
  let picked = null;
  const toggle = el('button', { class: 'btn editToggle', type: 'button', onclick: () => set(!on) }, 'Edit layout');
  const tabs = el('div', { class: 'tabs' });
  const chips = el('div', { class: 'chips' });
  const hint = el('span', { class: 'hint' }, 'Pick equipment, then click the floor. R turns it, Esc cancels. Drag placed equipment to move it.');
  const bar = el('div', { class: 'buildbar', hidden: true }, tabs, chips, hint);
  root.append(toggle, bar);

  const categories = [...new Set(Object.values(CATALOG).map((e) => e.category))];

  function paint() {
    toggle.textContent = on ? 'Done editing' : 'Edit layout';
    toggle.classList.toggle('active', on);
    bar.hidden = !on;
    tabs.replaceChildren(...categories.map((c) =>
      el('button', { class: `tab${c === category ? ' active' : ''}`, type: 'button', onclick: () => { category = c; paint(); } }, c)));
    chips.replaceChildren(...Object.entries(CATALOG).filter(([, e]) => e.category === category).map(([slug, e]) =>
      el('button', {
        class: `chip2${slug === picked ? ' active' : ''}`, type: 'button',
        onclick: () => { picked = slug; onPick(slug); paint(); },
      }, el('i', { style: `background:${e.color}` }), e.name)));
  }

  function set(next) {
    on = next;
    if (on && !category) category = categories[0];
    if (!on) picked = null;
    onMode(on);
    paint();
  }

  const off = sync.subscribe(() => {
    const ro = sync.status() === 'readonly';
    toggle.hidden = ro;
    if (ro && on) set(false);
  });
  paint();

  return {
    element: bar, // other edit-mode controls (the place actions) mount inside it
    isOn: () => on,
    clearPick: () => { picked = null; paint(); },
    close() { off(); toggle.remove(); bar.remove(); },
  };
}
