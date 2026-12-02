// The form for one item (a chemical, reagent, sample or consumable): how much is left with Take / Add / Set and a note,
// every detail field, hazard tags, stock and expiry badges, the stock history, and a printable label.
// A quantity change writes the item first and appends the history row only if that write succeeded, so two people
// taking at once cannot both succeed against a stale quantity.
import { el } from './dom.js';
import { toast } from './toast.js';
import { printLabel } from './labelprint.js';
import { saveNote } from './savenote.js';
import { buildIndex } from '../model/store.js';
import { updateContent } from '../model/edit.js';
import { HAZARDS, applyChange, expiryStatus, formatQty, historyOf, labelText, parseHazards, stockStatus } from '../model/inventory.js';

const CATEGORIES = ['chemical', 'reagent', 'sample', 'consumable', 'other'];
const STATES = ['solid', 'liquid', 'gas', 'solution'];
const field = (label, input) => el('label', { class: 'field' }, el('span', {}, label), input);
const when = (iso) => (Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '');

/** onSaved() is called after every save or quantity change, whatever its outcome, so the panel redraws from the data. */
export function buildItemForm({ item, sync, getUser, onClose, onSaved }) {
  const now = Date.now();
  const readonly = sync.status() === 'readonly';
  const user = () => getUser() || 'someone';

  const stock = stockStatus(item);
  const expiry = expiryStatus(item, now);
  const badge = (text, level) => el('span', { class: `badge ${level}` }, text);
  const badges = el('div', { class: 'badges' },
    stock === 'out' ? badge('out of stock', 'bad') : stock === 'low' ? badge('low stock', 'warn') : null,
    expiry === 'expired' ? badge('expired', 'bad') : expiry === 'soon' ? badge('expires soon', 'warn') : null);

  // quantity: take / add / set
  const amount = el('input', { type: 'number', step: 'any', min: '0', placeholder: `amount${item.unit ? ` (${item.unit})` : ''}`, disabled: readonly });
  const note = el('input', { placeholder: 'note (optional)', disabled: readonly });
  const change = async (action) => {
    let result;
    try {
      result = applyChange(item, { action, amount: amount.valueAsNumber, note: note.value }, user());
    } catch (e) {
      toast(e.message);
      return;
    }
    const written = await sync.edit('contents', result.item);
    if (written.ok) {
      sync.edit('log', result.log); // history only after the quantity really changed
      amount.value = '';
      note.value = '';
    } else {
      const why = saveNote(written);
      if (why) toast(why);
    }
    onSaved?.();
  };
  const quantity = el('div', { class: 'qtybox' },
    el('strong', { class: 'bigqty' }, formatQty(item.quantity, item.unit)),
    el('div', { class: 'row' }, amount, note),
    el('div', { class: 'row' },
      ...[['take', 'Take'], ['add', 'Add'], ['set', 'Set to']].map(([action, label]) =>
        el('button', { class: 'btn', type: 'button', disabled: readonly, onclick: () => change(action) }, label))));

  // details
  const text = (key, props = {}) => el('input', { value: item[key] ?? '', disabled: readonly, ...props });
  const select = (key, options) => el('select', { disabled: readonly }, [el('option', { value: '' }, '—'), ...options.map((o) => el('option', { value: o, selected: item[key] === o }, o))]);
  const inputs = {
    label: text('label'), category: select('category', CATEGORIES), state: select('state', STATES), unit: text('unit', { placeholder: 'mL, g, vials…' }),
    min_qty: text('min_qty', { type: 'number', step: 'any', min: '0', placeholder: 'reorder at' }), cas: text('cas'), concentration: text('concentration'),
    lot: text('lot'), supplier: text('supplier'), catalog_no: text('catalog_no'), received: text('received', { type: 'date' }),
    expiry: text('expiry', { type: 'date' }), slot: text('slot', { placeholder: 'A1' }), owner: text('owner'), sds_url: text('sds_url', { type: 'url' }),
  };
  const notes = el('textarea', { rows: 2, disabled: readonly }, item.notes ?? '');
  const held = new Set(parseHazards(item.hazard).tags);
  const hazardBoxes = HAZARDS.map((tag) => {
    const box = el('input', { type: 'checkbox', checked: held.has(tag), disabled: readonly });
    return { tag, box, node: el('label', { class: 'hz' }, box, tag.replace(/_/g, ' ')) };
  });
  const save = el('button', {
    class: 'btn primary', type: 'button', disabled: readonly,
    onclick: async () => {
      let row;
      try {
        const patch = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value]));
        patch.notes = notes.value;
        patch.hazard = hazardBoxes.filter((h) => h.box.checked).map((h) => h.tag).join(',');
        row = updateContent(item, patch, user());
      } catch (e) {
        toast(e.message); // a value that is not allowed: say which, and keep what was typed
        return;
      }
      const slow = setTimeout(() => toast('Still saving… waiting for the connection.'), 3000);
      const res = await sync.edit('contents', row);
      clearTimeout(slow);
      const why = saveNote(res);
      if (why) toast(why);
      onSaved?.();
    },
  }, 'Save details');

  // history
  const history = historyOf(sync.getData(), item.id).slice(0, 8);
  const historyList = history.length
    ? el('ul', { class: 'history' }, history.map((l) => el('li', {},
      `${when(l.updated_at)} · ${l.updated_by || 'someone'} · ${l.action} ${l.delta > 0 ? '+' : ''}${l.delta} ${l.unit} → ${l.qty_after}${l.note ? ` — ${l.note}` : ''}`)))
    : el('p', { class: 'muted' }, 'No changes recorded yet.');

  const print = () => printLabel(labelText(buildIndex(sync.getData()), { kind: 'content', id: item.id }, Date.now()));

  return el('section', { class: 'itemform' },
    el('div', { class: 'row' }, el('h3', {}, item.label || 'Item'), el('button', { class: 'btn', type: 'button', onclick: onClose }, '×')),
    badges, quantity,
    el('h3', {}, 'Details'),
    ...Object.entries(inputs).map(([k, input]) => field(k.replace(/_/g, ' '), input)),
    field('notes', notes),
    el('div', { class: 'hazards' }, el('span', { class: 'muted' }, 'Hazards'), ...hazardBoxes.map((h) => h.node)),
    el('div', { class: 'row' }, save, el('button', { class: 'btn', type: 'button', onclick: print }, 'Print label')),
    el('h3', {}, 'History'), historyList);
}
