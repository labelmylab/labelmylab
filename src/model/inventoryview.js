// The rows behind the Inventory page: every live, placed item with where it is and how it stands, plus filtering,
// sorting and the CSV export. Pure.
import { breadcrumb, isPlaced, locate } from './store.js';
import { expiryStatus, formatQty, itemsToCsv, parseHazards, stockStatus } from './inventory.js';

export const COLUMNS = ['name', 'qty', 'unit', 'location', 'expiry', 'hazards', 'owner', 'supplier', 'catalog_no', 'cas', 'lot'];

/** One row per live item whose place chain is intact, with its path (building down to the item) and statuses. */
export function inventoryRows(ix, nowMs) {
  const out = [];
  for (const it of ix.rows.content.values()) {
    if (it.type !== 'item') continue;
    const ref = { kind: 'content', id: it.id };
    if (!isPlaced(ix, ref)) continue;
    const path = breadcrumb(ix, ref).slice(1).map((n) => n.name);
    const { roomId, equipmentId } = locate(ix, ref);
    out.push({
      ref, name: it.label, qty: it.quantity, unit: it.unit, qtyText: formatQty(it.quantity, it.unit), path, roomId, equipmentId,
      expiry: it.expiry, expiryStatus: expiryStatus(it, nowMs), stockStatus: stockStatus(it), hazards: parseHazards(it.hazard).tags,
      owner: it.owner, supplier: it.supplier, catalog_no: it.catalog_no, cas: it.cas, lot: it.lot,
    });
  }
  return out;
}

/** Every given filter must match. text looks at name, CAS, lot, supplier, owner and the path. */
export function filterRows(rows, { text, low, expiring, expired, hazard, roomId, owner } = {}) {
  const q = String(text ?? '').trim().toLowerCase();
  const who = String(owner ?? '').trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !`${r.name} ${r.cas} ${r.lot} ${r.supplier} ${r.owner} ${r.path.join(' ')}`.toLowerCase().includes(q)) return false;
    if (low && !['low', 'out'].includes(r.stockStatus)) return false;
    if (expiring && r.expiryStatus !== 'soon') return false;
    if (expired && r.expiryStatus !== 'expired') return false;
    if (hazard && !r.hazards.includes(hazard)) return false;
    if (roomId && r.roomId !== roomId) return false;
    if (who && String(r.owner ?? '').trim().toLowerCase() !== who) return false;
    return true;
  });
}

const KEY = {
  name: (r) => r.name,
  qty: (r) => r.qty,
  expiry: (r) => r.expiry,
  path: (r) => r.path.slice(0, -1).join(' › '),
  owner: (r) => r.owner,
};

/** A sorted copy: key is name|qty|expiry|path|owner; blank or missing values come last whichever way it sorts. */
export function sortRows(rows, key, dir = 'asc') {
  const get = KEY[key] ?? KEY.name;
  const blank = (v) => v == null || v === '';
  const sign = dir === 'desc' ? -1 : 1;
  return rows.map((r, i) => ({ r, i })).sort((a, b) => {
    const x = get(a.r);
    const y = get(b.r);
    if (blank(x) && blank(y)) return a.i - b.i;
    if (blank(x)) return 1;
    if (blank(y)) return -1;
    const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return cmp * sign || a.i - b.i;
  }).map((e) => e.r);
}

/** CSV of the given rows (location is the path without the item itself). */
export const toCsv = (rows) => itemsToCsv(rows.map((r) => ({
  name: r.name, qty: r.qty, unit: r.unit, location: r.path.slice(0, -1).join(' › '), expiry: r.expiry,
  hazards: r.hazards.join('; '), owner: r.owner, supplier: r.supplier, catalog_no: r.catalog_no, cas: r.cas, lot: r.lot,
})), COLUMNS);
