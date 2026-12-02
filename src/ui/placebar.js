// Edit-mode actions for the place you are looking at: add a building / floor / room, rename, resize, delete.
// Deleting something that is not empty asks what to do with what is inside.
import { el } from './dom.js';
import { askText, askSize, askChoice } from './dialogs.js';
import { chooseRoom } from './movedialog.js';
import { toast } from './toast.js';
import { buildIndex, getRow } from '../model/store.js';
import { softDelete } from '../model/edit.js';
import { addBuilding, addFloor, addRoom, renamePlace, resizeRoom, deleteAllowed, cascadeDelete, moveAllEquipment } from '../model/places.js';

const TAB = { building: 'buildings', floor: 'floors', room: 'rooms' };

export function mountPlaceBar(root, { sync, getUser }) {
  const bar = el('div', { class: 'placebar', hidden: true });
  root.prepend(bar); // sits at the top of the build bar
  let ref = { kind: 'campus' };
  let on = false;
  const who = () => getUser() || 'someone';
  const send = (tab, row) => sync.edit(tab, row);
  const attempt = async (fn) => {
    try { await fn(); } catch (e) { toast(e.message); }
  };

  async function remove() {
    const data = sync.getData();
    const ix = buildIndex(data);
    const row = getRow(ix, ref);
    if (!row) return;
    if (deleteAllowed(ix, ref)) { send(TAB[ref.kind], softDelete(row, who())); return; }
    const inside = cascadeDelete(data, ref, who()).length - 1;
    const options = ref.kind === 'room' ? ['Move the equipment to another room…', 'Delete everything inside'] : ['Delete everything inside'];
    const pick = await askChoice(`Delete “${row.name}”`, `It still has ${inside} thing${inside === 1 ? '' : 's'} inside (rooms, equipment and what is stored in them).`, options);
    if (pick === null) return;
    if (ref.kind === 'room' && pick === 0) {
      const target = await chooseRoom(ix, ref.id);
      if (!target) return;
      await Promise.all(moveAllEquipment(data, ref.id, target, who()).map((e) => send('equipment', e)));
      send('rooms', softDelete(row, who()));
      return;
    }
    for (const { tab, row: r } of cascadeDelete(data, ref, who())) send(tab, r);
  }

  const button = (label, fn) => el('button', { class: 'btn', type: 'button', onclick: () => attempt(fn) }, label);
  const rename = (row) => async () => {
    const name = await askText('Rename', row.name);
    if (name) send(TAB[ref.kind], renamePlace(row, name, who()));
  };

  function paint() {
    bar.hidden = !on;
    if (!on) return;
    const ix = buildIndex(sync.getData());
    const row = ref.kind === 'campus' ? null : getRow(ix, ref);
    const items = [];
    if (ref.kind === 'campus') items.push(button('+ Building', async () => { const n = await askText('New building'); if (n) send('buildings', addBuilding(sync.getData(), n, who())); }));
    if (ref.kind === 'building') items.push(button('+ Floor', async () => { const n = await askText('New floor'); if (n) send('floors', addFloor(sync.getData(), ref.id, n, who())); }));
    if (ref.kind === 'floor') {
      items.push(button('+ Room', async () => {
        const n = await askText('New room');
        const size = n && (await askSize('Room size', 6, 4));
        if (size) send('rooms', addRoom(sync.getData(), ref.id, { name: n, ...size }, who()));
      }));
    }
    if (row) items.push(button('Rename', rename(row)));
    if (ref.kind === 'room' && row) {
      items.push(button('Resize…', async () => {
        const size = await askSize('Room size', row.w, row.d);
        if (size) send('rooms', resizeRoom(row, size, who()));
      }));
    }
    if (row) items.push(button('Delete', remove));
    bar.replaceChildren(el('span', { class: 'hint' }, row ? `${ref.kind}: ${row.name}` : 'campus'), ...items);
  }

  const off = sync.subscribe(() => paint());
  return {
    set(nextRef, editOn) { ref = nextRef; on = editOn && sync.status() !== 'readonly'; paint(); },
    setEditMode(editOn) { on = editOn && sync.status() !== 'readonly'; paint(); },
    close() { off(); bar.remove(); },
  };
}
