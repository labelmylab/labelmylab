// Top-centre breadcrumb (Campus › Main › Ground › Lab, each part clickable), a back button, and the floor chips
// (top floor first) for moving between the floors of the current building.
import { el } from './dom.js';
import { buildIndex, breadcrumb, childrenOf } from '../model/store.js';

export function mountBreadcrumb(root, { onGo, onUp }) {
  const back = el('button', { class: 'btn', type: 'button', title: 'Up one level (Esc)', onclick: onUp }, '↑');
  const crumbs = el('div', { class: 'crumbs' });
  const floors = el('div', { class: 'floorchips' });
  const bar = el('div', { class: 'breadbar' }, back, crumbs, floors);
  root.append(bar);

  return {
    /** Redraw for the current place (ref) from the current data. */
    set(ref, data) {
      const ix = buildIndex(data);
      const parts = breadcrumb(ix, ref);
      back.disabled = parts.length <= 1;
      crumbs.replaceChildren(...parts.flatMap((p, i) => {
        const last = i === parts.length - 1;
        const target = p.kind === 'campus' ? { kind: 'campus' } : { kind: p.kind, id: p.id };
        const node = last ? el('span', { class: 'here' }, p.name) : el('button', { class: 'crumb', type: 'button', onclick: () => onGo(target) }, p.name);
        return i ? [el('span', { class: 'sep' }, '›'), node] : [node];
      }));
      const building = parts.find((p) => p.kind === 'building');
      const floor = parts.find((p) => p.kind === 'floor');
      const list = building ? [...childrenOf(ix, { kind: 'building', id: building.id })].reverse() : [];
      floors.hidden = list.length < 2;
      floors.replaceChildren(...list.map((f) =>
        el('button', { class: `chip2${floor?.id === f.id ? ' active' : ''}`, type: 'button', onclick: () => onGo({ kind: 'floor', id: f.id }) }, f.name || `Level ${f.level}`)));
    },
    close: () => bar.remove(),
  };
}
