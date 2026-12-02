// Right-hand panel for the selected equipment: what is inside it first (always open, with quantity, who keeps it and
// warnings), then run status for instruments, then its details. Every edit is a pure function from model/edit.js whose
// result goes to sync.edit; the panel holds no data of its own.
import { el } from './dom.js';
import { toast } from './toast.js';
import { buildIndex, getRow } from '../model/store.js';
import { effectiveStatus, remainingMs, formatCountdown } from '../model/status.js';
import { addContent, updateContent, updateEquipment, softDelete, startRun, finishRun } from '../model/edit.js';
import { rotateEquipment, moveToRoom } from '../model/layout.js';
import { chooseRoom } from './movedialog.js';
import { resolveKind } from '../catalog/catalog.js';
import { contentsTree, itemFlags, quantityText } from '../model/contentsview.js';
import { runLogRow } from '../model/usage.js';
import { buildItemForm } from './itemform.js';
import { buildBulkPaste } from './bulkpaste.js';
import { createRenderGate } from './rendergate.js';

const localInputValue = (ms) => {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function mountPanel(root, { sync, getUser, onSelectContent, onClose, getEditMode }) {
  const wrap = el('aside', { class: 'panel', hidden: true });
  root.append(wrap);
  let equipmentId = null;
  let editing = null; // group (rack…) whose rename form is open
  let selectedItem = null; // item whose full form is open under its row
  let adding = null; // { parentId, type }: the one add form that is open ('' parent = the equipment itself)
  let pasteFor = null; // parent id whose "paste many items" box is open
  let detailsOpen = false;
  let focusAdd = false; // put the cursor in the add form's name box after the next redraw
  let countdownEl = null;

  const typing = () => wrap.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  const gate = createRenderGate({ typing }); // a sync update never redraws over a click in progress or unsaved edits

  const readonly = () => sync.status() === 'readonly';
  const who = () => getUser() || 'someone';
  const send = async (tab, row) => {
    const res = await sync.edit(tab, row);
    if (!res.ok && res.reason === 'readonly') toast('This sheet is read-only for you.');
    return res;
  };
  const attempt = (fn) => {
    try { return fn(); } catch (e) { toast(e.message); return null; }
  };
  const field = (label, input) => el('label', { class: 'field' }, el('span', {}, label), input);
  const disabled = () => readonly();

  function titleRow(eq) {
    return el('div', { class: 'row' }, el('h2', {}, eq.name || 'Equipment'), el('button', { class: 'btn', type: 'button', onclick: () => { onClose?.(); } }, '×'));
  }

  /** Name, owner, temperature, notes: tucked away, since what is inside matters more. */
  function details(eq) {
    const commit = (key) => (e) => attempt(() => send('equipment', updateEquipment(eq, { [key]: e.target.value }, who())));
    const d = el('details', { class: 'details' },
      el('summary', {}, 'Details'),
      field('Name', el('input', { value: eq.name ?? '', disabled: disabled(), onchange: commit('name') })),
      field('Owner', el('input', { value: eq.owner ?? '', disabled: disabled(), onchange: commit('owner') })),
      field('Temperature °C', el('input', { type: 'number', value: eq.temp_c ?? '', disabled: disabled(), onchange: commit('temp_c') })),
      field('Notes', el('textarea', { rows: 2, disabled: disabled(), onchange: commit('notes') }, eq.notes ?? '')));
    d.open = detailsOpen;
    d.addEventListener('toggle', () => { detailsOpen = d.open; });
    return d;
  }

  /** Rotate, move to another room, delete: only while the layout is being edited. */
  function editActions(ix, eq) {
    if (!getEditMode?.()) return null;
    const room = getRow(ix, { kind: 'room', id: eq.room_id });
    return el('section', { class: 'editactions' },
      el('button', { class: 'btn', type: 'button', disabled: disabled() || !room, onclick: () => send('equipment', rotateEquipment(eq, room, who())) }, 'Rotate 90°'),
      el('button', {
        class: 'btn', type: 'button', disabled: disabled(),
        onclick: async () => {
          const target = await chooseRoom(buildIndex(sync.getData()), eq.room_id);
          if (target) send('equipment', moveToRoom(eq, target, who()));
        },
      }, 'Move to room…'),
      el('button', {
        class: 'btn', type: 'button', disabled: disabled(),
        onclick: () => { if (confirm(`Delete “${eq.name}” and hide what is stored in it?`)) send('equipment', softDelete(eq, who())); },
      }, 'Delete'));
  }

  function runSection(eq) {
    const now = Date.now();
    const state = effectiveStatus(eq, now);
    countdownEl = null;
    if (state === 'idle') {
      const what = el('input', { placeholder: 'What is running?', disabled: disabled() });
      const user = el('input', { value: getUser() ?? '', placeholder: 'Who', disabled: disabled() });
      const end = el('input', { type: 'datetime-local', value: localInputValue(now + 30 * 60000), disabled: disabled() });
      return el('section', {}, el('h3', {}, 'Run status — idle'),
        field('What', what), field('Who', user), field('Ends at', end),
        el('button', {
          class: 'btn primary', type: 'button', disabled: disabled(),
          onclick: async () => {
            let next;
            try { next = startRun(eq, { label: what.value, runUser: user.value, endIso: new Date(end.value).toISOString() }, who()); } catch (e) { toast(e.message); return; }
            if ((await send('equipment', next)).ok) sync.edit('log', runLogRow(next, 'run_start', who())); // run history, for the Usage page
          },
        }, 'Start run'));
    }
    countdownEl = el('strong', {}, formatCountdown(remainingMs(eq, now)));
    return el('section', {}, el('h3', {}, state === 'done' ? 'Run status — done' : 'Run status — running'),
      el('p', {}, `${eq.running_label || 'Running'} · ${eq.run_user || 'someone'} · `, countdownEl),
      el('button', {
        class: 'btn primary', type: 'button', disabled: disabled(),
        onclick: async () => {
          const ended = runLogRow(eq, 'run_end', who()); // minutes are counted up to this moment
          if ((await send('equipment', finishRun(eq, who()))).ok) sync.edit('log', ended);
        },
      }, 'Mark collected'));
  }

  // ---- adding -------------------------------------------------------------------------------------------------

  const openAdd = (parentId, type) => { adding = { parentId, type }; pasteFor = null; focusAdd = true; render(); };
  const closeAdd = () => { adding = null; pasteFor = null; render(); };

  /** One small form: an item (name, how much, unit) or a rack (name). Stays open so several can be added in a row. */
  function addForm(eq, parentId, type) {
    const item = type === 'item';
    const name = el('input', { class: 'name', placeholder: item ? 'Item name, e.g. Acetone' : 'Rack name, e.g. Rack 1', disabled: disabled() });
    const qty = item ? el('input', { class: 'qty', type: 'number', step: 'any', min: '0', placeholder: 'Qty', disabled: disabled() }) : null;
    const unit = item ? el('input', { class: 'unit', placeholder: 'unit', disabled: disabled() }) : null;
    const submit = () => attempt(() => {
      let row = addContent(sync.getData(), { equipment_id: eq.id, parent_id: parentId, type, label: name.value }, who());
      if (item && (qty.value !== '' || unit.value.trim())) row = updateContent(row, { quantity: qty.value, unit: unit.value }, who());
      send('contents', row);
      focusAdd = true;
      render();
    });
    for (const input of [name, qty, unit]) input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    return el('div', { class: 'addbox' },
      el('div', { class: 'addrow' }, name, qty, unit),
      el('div', { class: 'addrow' },
        el('button', { class: 'btn primary', type: 'button', disabled: disabled(), onclick: submit }, item ? 'Add item' : 'Add rack'),
        item ? el('button', { class: 'btn', type: 'button', title: 'Add many items from a spreadsheet', disabled: disabled(), onclick: () => { pasteFor = pasteFor === parentId ? null : parentId; render(); } }, 'Paste many…') : null,
        el('button', { class: 'btn', type: 'button', onclick: closeAdd }, 'Done')),
      item && pasteFor === parentId ? buildBulkPaste({ equipmentId: eq.id, parentId, sync, getUser: who, onDone: () => { pasteFor = null; render(); } }) : null);
  }

  // ---- the list -----------------------------------------------------------------------------------------------

  /** Rename form for a rack (or an older drawer or box). */
  function editForm(row) {
    const inputs = { label: el('input', { value: row.label ?? '' }), owner: el('input', { value: row.owner ?? '' }), notes: el('textarea', { rows: 2 }, row.notes ?? '') };
    return el('div', { class: 'editform' },
      Object.entries(inputs).map(([k, input]) => field(k, input)),
      el('button', {
        class: 'btn primary', type: 'button', disabled: disabled(),
        onclick: () => attempt(() => {
          send('contents', updateContent(row, Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])), who()));
          editing = null;
          render();
        }),
      }, 'Save'),
      el('button', { class: 'btn', type: 'button', onclick: () => { editing = null; render(); } }, 'Cancel'));
  }

  function itemRow(eq, row) {
    const open = selectedItem === row.id;
    const li = el('li', { class: `itemrow${open ? ' open' : ''}` },
      el('div', { class: 'line' },
        el('button', { class: 'label', type: 'button', title: 'Open this item', onclick: () => { selectedItem = open ? null : row.id; render(); } }, row.label || '(unnamed)'),
        el('span', { class: 'qty' }, quantityText(row)),
        itemFlags(row, Date.now()).map((f) => el('span', { class: `flag ${f.level}` }, f.text)),
        row.owner ? el('span', { class: 'owner', title: 'Kept by' }, row.owner) : null,
        el('button', {
          class: 'btn', type: 'button', title: 'Delete', disabled: disabled(),
          onclick: () => { if (confirm(`Delete “${row.label}”?`)) send('contents', softDelete(row, who())); },
        }, '🗑')));
    if (open) li.append(buildItemForm({ item: row, sync, getUser: who, onClose: () => { selectedItem = null; render(); }, onSaved: render }));
    return li;
  }

  /** A rack (or an older drawer or box) with everything in it. */
  function group(eq, node) {
    const { row } = node;
    const head = el('div', { class: 'grouphead' },
      el('span', { class: 'kind' }, row.type),
      el('button', { class: 'label', type: 'button', title: 'Show in the lab', onclick: () => onSelectContent?.(row.id) }, row.label || '(unnamed)'),
      row.owner && row.type === 'box' ? el('span', { class: 'owner', title: 'Kept by' }, row.owner) : null,
      el('span', { class: 'count' }, node.items ? plural(node.items, 'item') : 'empty'),
      el('button', { class: 'btn', type: 'button', title: 'Rename', onclick: () => { editing = editing === row.id ? null : row.id; render(); } }, '✎'),
      el('button', {
        class: 'btn', type: 'button', title: 'Delete', disabled: disabled(),
        onclick: () => { if (confirm(`Delete “${row.label}”${node.items ? ` and hide its ${plural(node.items, 'item')}` : ''}?`)) send('contents', softDelete(row, who())); },
      }, '🗑'));
    const here = adding?.parentId === row.id;
    return el('li', { class: 'group' }, head,
      editing === row.id ? editForm(row) : null,
      node.kids.length ? el('ul', {}, node.kids.map((k) => (k.isItem ? itemRow(eq, k.row) : group(eq, k)))) : null,
      here ? addForm(eq, row.id, 'item')
        : row.type === 'rack' || row.type === 'shelf' ? el('button', { class: 'btn addbtn', type: 'button', disabled: disabled(), onclick: () => openAdd(row.id, 'item') }, '+ item') : null); // older drawers and boxes can no longer be added to
  }

  function contentsSection(ix, eq) {
    const tree = contentsTree(ix, eq.id);
    const groups = tree.filter((n) => !n.isItem);
    const loose = tree.filter((n) => n.isItem);
    const total = tree.reduce((n, t) => n + t.items, 0);
    return el('section', { class: 'contents' },
      el('div', { class: 'row' }, el('h3', {}, 'Inside'), el('span', { class: 'muted total' }, total ? plural(total, 'item') : '')),
      tree.length ? null : el('p', { class: 'muted' }, 'Nothing stored here yet. Add the first item below.'),
      groups.length ? el('ul', { class: 'groups' }, groups.map((g) => group(eq, g))) : null,
      loose.length ? el('div', { class: 'loose' }, groups.length ? el('div', { class: 'looseh' }, 'Not in a rack') : null, el('ul', {}, loose.map((n) => itemRow(eq, n.row)))) : null,
      adding?.parentId === '' ? addForm(eq, '', adding.type) : el('div', { class: 'addactions' },
        el('button', { class: 'btn primary', type: 'button', disabled: disabled(), onclick: () => openAdd('', 'item') }, '+ Add item'),
        el('button', { class: 'btn', type: 'button', disabled: disabled(), onclick: () => openAdd('', 'rack') }, '+ Add rack')));
  }

  function render() {
    gate.clear();
    const ix = buildIndex(sync.getData());
    const eq = equipmentId ? getRow(ix, { kind: 'equipment', id: equipmentId }) : null;
    document.body.classList.toggle('panel-open', !!eq); // on a phone the panel is a bottom sheet and hides the other controls
    if (!eq) { wrap.hidden = true; wrap.replaceChildren(); countdownEl = null; return; }
    wrap.hidden = false;
    countdownEl = null;
    const runs = resolveKind(eq).runs; // storage has no run status: it is on whenever it is in the lab
    wrap.replaceChildren(...[titleRow(eq), editActions(ix, eq), runs ? runSection(eq) : null, contentsSection(ix, eq), details(eq)].filter(Boolean));
    if (focusAdd) {
      focusAdd = false;
      wrap.querySelector('.addbox .name')?.focus();
    }
  }

  const off = sync.subscribe(() => { if (gate.update()) render(); });
  wrap.addEventListener('focusout', () => setTimeout(() => { if (gate.flush()) render(); }, 0));
  wrap.addEventListener('pointerdown', () => gate.press());
  const lift = () => setTimeout(() => { gate.release(); if (gate.flush()) render(); }, 80); // after the click has been delivered
  document.addEventListener('pointerup', lift);
  document.addEventListener('pointercancel', lift);
  const edited = (e) => { if (e.target.closest?.('.itemform, .editform')) gate.edit(); };
  wrap.addEventListener('input', edited);
  wrap.addEventListener('change', edited);
  const timer = setInterval(() => {
    if (!equipmentId || !countdownEl) return;
    const eq = getRow(buildIndex(sync.getData()), { kind: 'equipment', id: equipmentId });
    if (!eq) return;
    const now = Date.now();
    if (effectiveStatus(eq, now) !== 'running') { if (!typing()) render(); return; }
    countdownEl.textContent = formatCountdown(remainingMs(eq, now));
  }, 1000);

  return {
    show(id) {
      if (id !== equipmentId) { selectedItem = null; pasteFor = null; adding = null; editing = null; }
      equipmentId = id;
      editing = null;
      render();
    },
    hide() { equipmentId = null; render(); },
    refresh: render,
    close() { off(); clearInterval(timer); document.removeEventListener('pointerup', lift); document.removeEventListener('pointercancel', lift); wrap.remove(); document.body.classList.remove('panel-open'); },
  };
}
