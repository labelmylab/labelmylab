// The Inventory page: every item in the lab, where it is and how much is left. Search, filters (low stock, expiring,
// expired, hazard, room, owner), sortable columns, a click jumps to the item, and Export CSV downloads what is shown
// (filtered to low stock it is a reorder list with supplier and catalogue number). Redraws as the sheet syncs.
import { el } from './dom.js';
import { openPage } from './page.js';
import { buildIndex, childrenOf, locate } from '../model/store.js';
import { HAZARDS } from '../model/inventory.js';
import { filterRows, inventoryRows, sortRows, toCsv } from '../model/inventoryview.js';

const HEADS = [['name', 'Item'], ['qty', 'Quantity'], ['path', 'Where'], ['expiry', 'Expires'], ['owner', 'Kept by']];

function download(filename, text) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function roomChoices(ix) {
  const out = [];
  for (const b of childrenOf(ix, { kind: 'campus' })) {
    for (const f of childrenOf(ix, { kind: 'building', id: b.id })) {
      for (const r of childrenOf(ix, { kind: 'floor', id: f.id })) out.push([r.id, `${b.name} › ${f.name} › ${r.name}`]);
    }
  }
  return out;
}

export function mountInventory(root, { sync, onGo }) {
  const filters = { text: '', low: false, expiring: false, expired: false, hazard: '', roomId: '', owner: '' };
  let sortKey = 'name';
  let dir = 'asc';
  const button = el('button', { class: 'btn', type: 'button', onclick: open }, 'Inventory');
  root.append(button);

  function open() {
    const page = openPage('Inventory');
    const count = el('span', { class: 'muted' });
    const table = el('div', { class: 'tablewrap' });
    const text = el('input', { type: 'search', placeholder: 'Search name, CAS, lot, supplier, owner, place…', value: filters.text, oninput: (e) => { filters.text = e.target.value; draw(); } });
    const check = (key, label) => el('label', { class: 'hz' }, el('input', { type: 'checkbox', checked: filters[key], onchange: (e) => { filters[key] = e.target.checked; draw(); } }), label);
    const select = (key, label) => {
      const s = el('select', { onchange: (e) => { filters[key] = e.target.value; draw(); } });
      s.dataset.label = label;
      return s;
    };
    const hazard = select('hazard', 'Any hazard');
    const room = select('roomId', 'Any room');
    const owner = select('owner', 'Anyone');
    const fill = (s, options) => {
      const key = s.dataset.label;
      const current = filters[{ 'Any hazard': 'hazard', 'Any room': 'roomId', Anyone: 'owner' }[key]];
      s.replaceChildren(el('option', { value: '' }, key), ...options.map(([v, l]) => el('option', { value: v, selected: v === current }, l)));
    };
    const exportCsv = el('button', { class: 'btn', type: 'button', onclick: () => { download('labelmylab-inventory.csv', toCsv(visible())); } }, 'Export CSV');
    page.body.append(
      el('div', { class: 'filters' }, text, check('low', 'Low or out'), check('expiring', 'Expiring soon'), check('expired', 'Expired'), hazard, room, owner, count, exportCsv),
      table);

    const visible = () => sortRows(filterRows(inventoryRows(buildIndex(sync.getData()), Date.now()), filters), sortKey, dir);

    function draw() {
      const ix = buildIndex(sync.getData());
      const all = inventoryRows(ix, Date.now());
      fill(hazard, HAZARDS.map((h) => [h, h.replace(/_/g, ' ')]));
      fill(room, roomChoices(ix));
      fill(owner, [...new Set(all.map((r) => r.owner).filter(Boolean))].sort().map((o) => [o, o]));
      const rows = sortRows(filterRows(all, filters), sortKey, dir);
      count.textContent = `${rows.length} of ${all.length} items`;
      const head = el('tr', {}, HEADS.map(([key, label]) =>
        el('th', { class: sortKey === key ? 'sorted' : '', onclick: () => { dir = sortKey === key && dir === 'asc' ? 'desc' : 'asc'; sortKey = key; draw(); } }, label, sortKey === key ? (dir === 'asc' ? ' ▲' : ' ▼') : '')));
      const body = rows.map((r) => el('tr', { class: 'clickable', onclick: () => { page.close(); onGo(locate(buildIndex(sync.getData()), r.ref)); } },
        el('td', {}, r.name, r.stockStatus === 'out' || r.expiryStatus === 'expired' ? el('span', { class: 'dot bad' }) : r.stockStatus === 'low' || r.expiryStatus === 'soon' ? el('span', { class: 'dot warn' }) : null,
          r.hazards.length ? el('small', { class: 'tags' }, r.hazards.map((h) => h.replace(/_/g, ' ')).join(', ')) : null),
        el('td', { class: r.stockStatus === 'out' ? 'bad' : r.stockStatus === 'low' ? 'warn' : '' }, r.qtyText),
        el('td', { class: 'muted' }, r.path.slice(0, -1).join(' › ')),
        el('td', { class: r.expiryStatus === 'expired' ? 'bad' : r.expiryStatus === 'soon' ? 'warn' : '' }, r.expiry),
        el('td', {}, r.owner)));
      table.replaceChildren(el('table', {}, el('thead', {}, head), el('tbody', {}, body.length ? body : el('tr', {}, el('td', { colspan: 5, class: 'muted' }, 'No items match.')))));
    }
    page.onClose(sync.subscribe(draw));
    draw();
  }

  return { close: () => button.remove() };
}
