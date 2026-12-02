// "Unplaced": things whose room, floor or parent is missing (deleted by a teammate, or hand-edited in the sheet).
// Equipment can be moved to a real room; anything else can be deleted. The button only shows when there is something.
import { el } from './dom.js';
import { toast } from './toast.js';
import { buildIndex, getRow, orphans } from '../model/store.js';
import { softDelete } from '../model/edit.js';
import { moveToRoom } from '../model/layout.js';
import { chooseRoom } from './movedialog.js';

const TAB = { building: 'buildings', floor: 'floors', room: 'rooms', equipment: 'equipment', content: 'contents' };

export function mountUnplaced(root, { sync, getUser }) {
  const button = el('button', { class: 'btn warn', type: 'button', hidden: true }, '');
  root.append(button);
  const who = () => getUser() || 'someone';

  async function show() {
    const ix = buildIndex(sync.getData());
    const list = el('div', { class: 'roomlist' });
    for (const ref of orphans(ix)) {
      const row = getRow(ix, ref);
      const name = row?.name || row?.label || ref.id;
      const act = ref.kind === 'equipment'
        ? el('button', {
          class: 'btn', type: 'button',
          onclick: async () => {
            const target = await chooseRoom(buildIndex(sync.getData()));
            if (target) { sync.edit('equipment', moveToRoom(row, target, who())); dialog.remove(); toast(`Moved ${name}`); }
          },
        }, 'Move to room…')
        : el('button', { class: 'btn', type: 'button', onclick: () => { sync.edit(TAB[ref.kind], softDelete(row, who())); dialog.remove(); } }, 'Delete');
      list.append(el('div', { class: 'row' }, el('span', { style: 'flex:1' }, `${ref.kind}: ${name}`), act));
    }
    const dialog = el('div', { class: 'overlay' }, el('div', { class: 'card' },
      el('h1', {}, 'Unplaced'),
      el('p', {}, 'These lost their room or parent. Move equipment into a room to bring it back.'),
      list,
      el('button', { class: 'btn', type: 'button', onclick: () => dialog.remove() }, 'Close')));
    document.body.append(dialog);
  }

  button.addEventListener('click', show);
  const paint = () => {
    const n = orphans(buildIndex(sync.getData())).length;
    button.hidden = n === 0;
    button.textContent = `⚠ ${n} unplaced`;
  };
  const off = sync.subscribe(paint);
  paint();
  return { close() { off(); button.remove(); } };
}
