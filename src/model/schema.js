// The sheet data contract: tab headers, row <-> object mapping, ids.

export const TABS = {
  buildings: ['id', 'name', 'position', 'updated_at', 'updated_by', 'deleted'],
  floors: ['id', 'building_id', 'name', 'level', 'updated_at', 'updated_by', 'deleted'],
  rooms: ['id', 'floor_id', 'name', 'x', 'z', 'w', 'd', 'position', 'updated_at', 'updated_by', 'deleted'],
  equipment: [
    'id', 'room_id', 'kind', 'name', 'x', 'z', 'rot', 'w', 'd', 'h', 'color', 'archetype', 'temp_c', 'owner',
    'notes', 'status', 'running_label', 'run_user', 'run_start', 'run_end', 'updated_at', 'updated_by', 'deleted',
  ],
  contents: [
    'id', 'equipment_id', 'parent_id', 'type', 'label', 'notes', 'owner', 'position', 'category', 'cas', 'concentration',
    'state', 'quantity', 'unit', 'min_qty', 'lot', 'supplier', 'catalog_no', 'received', 'expiry', 'hazard', 'sds_url',
    'slot', 'grid', 'updated_at', 'updated_by', 'deleted',
  ],
  log: ['id', 'content_id', 'action', 'delta', 'unit', 'qty_after', 'note', 'updated_at', 'updated_by', 'deleted'],
  meta: ['key', 'value', 'updated_at', 'updated_by'],
};

const NUMERIC = new Set(['x', 'z', 'rot', 'w', 'd', 'h', 'temp_c', 'level', 'position', 'quantity', 'min_qty', 'delta', 'qty_after']);

export const idColumn = (tab) => (tab === 'meta' ? 'key' : 'id');

function toNumber(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function toBool(v) {
  if (v === true || v === 1) return true;
  const s = String(v ?? '').trim().toLowerCase();
  return s === '1' || s === 'true';
}

/** A row with every column at its blank default (numbers null, deleted false, text ''). */
export function blankRow(tab) {
  const o = {};
  for (const col of TABS[tab]) o[col] = NUMERIC.has(col) ? null : col === 'deleted' ? false : '';
  return o;
}

/** values[0] is the sheet's own header row; columns may be reordered, missing or extra. */
export function rowsToObjects(tab, values) {
  const headers = (values[0] ?? []).map((h) => String(h ?? '').trim());
  const known = new Set(TABS[tab]);
  const idCol = idColumn(tab);
  const seen = new Set();
  const objects = [];
  let skipped = 0;
  for (const row of values.slice(1)) {
    if (!row || row.every((c) => c == null || String(c).trim() === '')) continue; // fully blank line
    const obj = blankRow(tab);
    headers.forEach((h, i) => {
      if (!known.has(h)) return;
      const v = row[i];
      obj[h] = NUMERIC.has(h) ? toNumber(v) : h === 'deleted' ? toBool(v) : v == null ? '' : String(v);
    });
    if (obj[idCol] === '' || seen.has(obj[idCol])) { skipped++; continue; }
    seen.add(obj[idCol]);
    objects.push(obj);
  }
  return { objects, skipped };
}

function cell(col, v) {
  if (col === 'deleted') return v ? '1' : '';
  if (v == null) return '';
  return typeof v === 'number' ? v : String(v);
}

/** Lay obj out in the sheet's own column order; columns obj does not carry keep their existing cell. */
export function objectToRow(headers, obj, existing = []) {
  return headers.map((h, i) => (Object.hasOwn(obj, h) ? cell(h, obj[h]) : existing[i] ?? ''));
}

export function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');
}

export const nowIso = () => new Date().toISOString();
