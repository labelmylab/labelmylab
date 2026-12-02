// "Move to room…": a small modal listing every room as Building › Floor › Room.
import { el } from './dom.js';
import { childrenOf } from '../model/store.js';

/** Resolves to the chosen room row, or null if cancelled. `exceptId` hides the room it is already in. */
export function chooseRoom(ix, exceptId = null) {
  return new Promise((resolve) => {
    const list = el('div', { class: 'roomlist' });
    for (const b of childrenOf(ix, { kind: 'campus' })) {
      for (const f of childrenOf(ix, { kind: 'building', id: b.id })) {
        for (const r of childrenOf(ix, { kind: 'floor', id: f.id })) {
          if (r.id === exceptId) continue;
          list.append(el('button', { class: 'btn', type: 'button', onclick: () => done(r) }, `${b.name} › ${f.name} › ${r.name}`));
        }
      }
    }
    if (!list.children.length) list.append(el('p', { class: 'muted' }, 'There is no other room to move to.'));
    const cancel = el('button', { class: 'btn', type: 'button', onclick: () => done(null) }, 'Cancel');
    const dialog = el('div', { class: 'overlay' }, el('div', { class: 'card' }, el('h1', {}, 'Move to room'), list, cancel));
    const done = (room) => { dialog.remove(); resolve(room); };
    document.body.append(dialog);
  });
}
