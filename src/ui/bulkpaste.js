// Paste rows copied from a spreadsheet into a box (or any container, or straight into the equipment) to create items.
// The preview lists what will be added and every row that cannot be, so nothing is dropped quietly.
import { el } from './dom.js';
import { toast } from './toast.js';
import { addContent, updateContent } from '../model/edit.js';
import { parseItems } from '../model/inventory.js';

export function buildBulkPaste({ equipmentId, parentId, sync, getUser, onDone }) {
  const area = el('textarea', { rows: 5, placeholder: 'label\tquantity\tunit\tcas\nAcetone\t2\tL\t67-64-1\n(paste rows copied from a spreadsheet; the first row names the columns)' });
  const preview = el('div', { class: 'muted' });
  const add = el('button', { class: 'btn primary', type: 'button', disabled: true }, 'Add items');
  const cancel = el('button', { class: 'btn', type: 'button', onclick: () => onDone() }, 'Cancel');

  const refresh = () => {
    const { items, errors } = parseItems(area.value);
    add.disabled = items.length === 0;
    add.textContent = items.length ? `Add ${items.length} item${items.length === 1 ? '' : 's'}` : 'Add items';
    preview.replaceChildren(
      items.length ? el('p', {}, `${items.length} ready: ${items.slice(0, 4).map((i) => i.label).join(', ')}${items.length > 4 ? '…' : ''}`) : '',
      ...errors.map((e) => el('p', { class: 'msg' }, e)),
    );
  };
  area.addEventListener('input', refresh);

  add.addEventListener('click', () => {
    const user = getUser() || 'someone';
    let added = 0;
    for (const { type, label, owner, ...rest } of parseItems(area.value).items) {
      try {
        const base = addContent(sync.getData(), { equipment_id: equipmentId, parent_id: parentId, type: 'item', label, owner }, user);
        sync.edit('contents', updateContent(base, rest, user)); // the optimistic edit lands in getData(), so positions keep counting up
        added++;
      } catch (e) {
        toast(`${label}: ${e.message}`);
      }
    }
    if (added) toast(`Added ${added} item${added === 1 ? '' : 's'}.`);
    onDone();
  });

  return el('div', { class: 'editform' }, area, preview, add, cancel);
}
