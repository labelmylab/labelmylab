// Inventory: what is where and how much. Units and quantities, stock and expiry status, taking and adding with a
// history row, totals across places, storage-safety warnings, the attention list, bulk paste, CSV and labels.
// Pure: nothing here touches the sheet or the DOM; callers hand the returned rows to sync.edit.
import { blankRow, newId, nowIso } from './schema.js';
import { breadcrumb, childrenOf, getRow, isPlaced, orphans, search } from './store.js';

export const HAZARDS = [
  'flammable', 'oxidizer', 'acid', 'base', 'toxic', 'corrosive', 'irritant', 'health', 'environmental', 'explosive',
  'compressed_gas', 'water_reactive', 'cryogenic', 'biohazard', 'radioactive',
];

/** Equipment kinds that may hold flammables (catalog slugs). Anywhere else a flammable item raises a warning. */
export const FLAMMABLE_RATED = ['flammables_cabinet', 'flammable_safe_fridge', 'chemical_storage_cabinet'];

const INCOMPATIBLE = [['flammable', 'oxidizer'], ['acid', 'base']];
const SOON_DAYS = 30;
const round9 = (n) => Math.round(n * 1e9) / 1e9;

// ---- units ------------------------------------------------------------------------------------------------

const MASS = { 'µg': 1e-6, mg: 1e-3, g: 1, kg: 1e3 }; // grams
const VOLUME = { 'µL': 1e-6, mL: 1e-3, L: 1 }; // litres
const ALIAS = { ug: 'µg', 'μg': 'µg', ul: 'µL', uL: 'µL', 'μL': 'µL', ml: 'mL', l: 'L' };
const normalizeUnit = (u) => {
  const t = String(u ?? '').trim();
  return ALIAS[t] ?? t;
};

/** { dim, value, unit }: mass in grams, volume in litres, anything else a count of that word. */
export function toBase(quantity, unit) {
  const q = Number(quantity) || 0;
  const u = normalizeUnit(unit);
  if (u in MASS) return { dim: 'mass', value: round9(q * MASS[u]), unit: 'g' };
  if (u in VOLUME) return { dim: 'volume', value: round9(q * VOLUME[u]), unit: 'L' };
  return { dim: 'count', value: q, unit: u };
}

/** A base-unit value shown in the largest unit that keeps the number at 1 or more (0.0005 L is 500 µL). */
export function bestUnit(value, dim) {
  const table = dim === 'mass' ? [['kg', 1e3], ['g', 1], ['mg', 1e-3], ['µg', 1e-6]] : [['L', 1], ['mL', 1e-3], ['µL', 1e-6]];
  if (!(value > 0)) return { quantity: 0, unit: table.find(([, f]) => f === 1)[0] };
  const [unit, factor] = table.find(([, f]) => value >= f - 1e-12) ?? table.at(-1);
  return { quantity: round9(value / factor), unit };
}

export function formatQty(quantity, unit) {
  if (quantity == null || !Number.isFinite(Number(quantity))) return '—';
  return `${Number(quantity)} ${unit ?? ''}`.trim();
}

// ---- status ------------------------------------------------------------------------------------------------

export function stockStatus(item) {
  const q = item.quantity;
  if (q == null) return 'none';
  if (q <= 0) return 'out';
  return item.min_qty != null && q <= item.min_qty ? 'low' : 'ok';
}

/** Expiry dates are YYYY-MM-DD; a date is in date through the end of that day. */
export function expiryStatus(item, nowMs) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(item.expiry ?? '').trim());
  if (!m) return 'none';
  const t = Date.parse(`${m[0]}T00:00:00Z`);
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== m[0]) return 'none';
  const today = Date.parse(`${new Date(nowMs).toISOString().slice(0, 10)}T00:00:00Z`);
  const days = Math.round((t - today) / 86400000);
  return days < 0 ? 'expired' : days <= SOON_DAYS ? 'soon' : 'ok';
}

// ---- taking and adding -------------------------------------------------------------------------------------

/** Take, add or set a quantity. Returns the new item row and the history row to append once the item write succeeds. */
export function applyChange(item, { action, amount, note }, user, now = nowIso()) {
  if (!['take', 'add', 'set'].includes(action)) throw new RangeError(`unknown action: ${action}`);
  if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new RangeError('the amount must be a number');
  if (action !== 'set' && amount <= 0) throw new RangeError('the amount must be more than zero');
  if (action === 'set' && amount < 0) throw new RangeError('a quantity cannot be negative');
  const before = item.quantity;
  if (action === 'take') {
    if (before == null) throw new RangeError('there is no quantity recorded to take from');
    if (amount > before + 1e-9) throw new RangeError(`only ${before} left`);
  }
  const after = round9(action === 'take' ? before - amount : action === 'add' ? (before ?? 0) + amount : amount);
  const delta = action === 'take' ? -amount : action === 'add' ? amount : round9(after - (before ?? 0));
  return {
    item: { ...item, quantity: after, updated_at: now, updated_by: user },
    log: {
      ...blankRow('log'), id: newId(), content_id: item.id, action, delta, unit: item.unit ?? '', qty_after: after,
      note: note ?? '', updated_at: now, updated_by: user,
    },
  };
}

export function parseHazards(text) {
  const tags = [];
  const unknown = [];
  for (const raw of String(text ?? '').split(/[,;]+/)) {
    const t = raw.trim().toLowerCase();
    if (!t) continue;
    const bucket = HAZARDS.includes(t) ? tags : unknown;
    if (!bucket.includes(t)) bucket.push(t);
  }
  return { tags, unknown };
}

// ---- totals, warnings, attention ---------------------------------------------------------------------------

const itemRow = (ix, ref) => {
  const row = ref.kind === 'content' ? getRow(ix, ref) : null;
  return row && row.type === 'item' ? row : null;
};

/** Where is it and how much is there in all: the matching items grouped by chemical (CAS, else name) and unit family. */
export function totals(ix, query) {
  const groups = new Map();
  for (const hit of search(ix, query, Number.MAX_SAFE_INTEGER)) {
    const row = itemRow(ix, hit.ref);
    if (!row) continue;
    const base = toBase(row.quantity, row.unit);
    const chem = String(row.cas || row.label).trim().toLowerCase();
    const key = `${chem}|${base.dim === 'count' ? `count:${base.unit.toLowerCase()}` : base.dim}`;
    const g = groups.get(key) ?? { key, name: row.label, cas: row.cas || '', dim: base.dim, unit: base.unit, value: 0, count: 0, rooms: new Set() };
    g.value += base.value;
    g.count++;
    if (hit.roomId) g.rooms.add(hit.roomId);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => {
      const shown = g.dim === 'count' ? { quantity: round9(g.value), unit: g.unit } : bestUnit(g.value, g.dim);
      return { key: g.key, name: g.name, cas: g.cas, dim: g.dim, total: shown.quantity, unit: shown.unit, count: g.count, rooms: g.rooms.size };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Every live thing stored in a piece of equipment (racks, drawers, boxes and items), however deep. Loop-safe. */
export function contentsUnder(ix, equipmentId) {
  const out = [];
  const seen = new Set();
  const walk = (ref) => {
    for (const child of childrenOf(ix, ref)) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
      walk({ kind: 'content', id: child.id });
    }
  };
  walk({ kind: 'equipment', id: equipmentId });
  return out;
}

const itemsUnder = (ix, equipmentId) => contentsUnder(ix, equipmentId).filter((c) => c.type === 'item');

/** Warnings only (storage never blocks): a flammable outside rated equipment, and incompatible hazards sharing equipment. */
export function storageWarnings(ix) {
  const out = [];
  for (const eq of ix.rows.equipment.values()) {
    const items = itemsUnder(ix, eq.id).map((it) => ({ it, tags: parseHazards(it.hazard).tags }));
    for (const { it, tags } of items) {
      if (tags.includes('flammable') && !FLAMMABLE_RATED.includes(eq.kind)) {
        out.push({ ref: { kind: 'content', id: it.id }, equipmentId: eq.id, message: `Flammable “${it.label}” is stored in “${eq.name || eq.kind}”, which is not flammable-rated` });
      }
    }
    const present = new Set(items.flatMap((x) => x.tags));
    for (const [a, b] of INCOMPATIBLE) {
      if (present.has(a) && present.has(b)) {
        out.push({ ref: { kind: 'equipment', id: eq.id }, equipmentId: eq.id, message: `${a[0].toUpperCase()}${a.slice(1)} and ${b} items are stored together in “${eq.name || eq.kind}”` });
      }
    }
  }
  return out;
}

/** Everything that needs a look, each item listed once under its worst problem of each kind. */
export function attention(ix, nowMs) {
  const result = { expired: [], soon: [], low: [], out: [], warnings: storageWarnings(ix), orphans: orphans(ix) };
  for (const row of ix.rows.content.values()) {
    if (row.type !== 'item') continue;
    const ref = { kind: 'content', id: row.id };
    if (!isPlaced(ix, ref)) continue;
    const expiry = expiryStatus(row, nowMs);
    if (expiry === 'expired') result.expired.push(ref);
    else if (expiry === 'soon') result.soon.push(ref);
    const stock = stockStatus(row);
    if (stock === 'out') result.out.push(ref);
    else if (stock === 'low') result.low.push(ref);
  }
  return result;
}

// ---- bulk paste, CSV, labels, history ----------------------------------------------------------------------

const PASTE_COLUMNS = ['label', 'category', 'cas', 'concentration', 'state', 'quantity', 'unit', 'min_qty', 'lot', 'supplier', 'catalog_no', 'received', 'expiry', 'hazard', 'sds_url', 'slot', 'notes', 'owner'];
const NUMBERS = new Set(['quantity', 'min_qty']);
const DATES = new Set(['received', 'expiry']);
const NO_HEADER = 'Paste rows with a header line that names the columns, such as: label, quantity, unit.';

function splitLine(line, delimiter) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { cells.push(cell); cell = ''; } else cell += ch;
  }
  cells.push(cell);
  return cells;
}

/** Rows copied from a spreadsheet (tab or comma separated, header first) into new items; bad rows are reported, never dropped quietly. */
export function parseItems(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l, i) => ({ text: l, n: i + 1 })).filter((l) => l.text.trim() !== '');
  if (!lines.length) return { items: [], errors: [NO_HEADER] };
  const delimiter = lines[0].text.includes('\t') ? '\t' : ',';
  const header = splitLine(lines[0].text, delimiter).map((h) => h.trim().toLowerCase()).map((h) => (h === 'name' ? 'label' : h));
  if (!header.includes('label')) return { items: [], errors: [NO_HEADER] };
  const items = [];
  const errors = [];
  for (const { text: line, n } of lines.slice(1)) {
    const cells = splitLine(line, delimiter);
    const item = { type: 'item' };
    let bad = null;
    header.forEach((col, i) => {
      const v = (cells[i] ?? '').trim();
      if (!PASTE_COLUMNS.includes(col) || v === '' || bad) return;
      if (NUMBERS.has(col)) {
        const num = Number(v);
        if (!Number.isFinite(num) || num < 0) bad = `row ${n}: ${col} “${v}” is not a number`;
        else item[col] = num;
      } else if (DATES.has(col)) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) bad = `row ${n}: ${col} “${v}” should look like 2026-12-31`;
        else item[col] = v;
      } else if (col === 'hazard') {
        const { tags, unknown } = parseHazards(v);
        if (unknown.length) bad = `row ${n}: unknown hazard “${unknown[0]}”`;
        else item.hazard = tags.join(',');
      } else item[col] = v;
    });
    if (!bad && !item.label) bad = `row ${n}: the label is missing`;
    if (bad) errors.push(bad);
    else items.push(item);
  }
  return { items, errors };
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const itemsToCsv = (rows, columns) =>
  `${[columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\n')}\n`;

/** The text of a printable label: name, CAS, concentration, lot, expiry, hazards in words, owner and where it lives. */
export function labelText(ix, ref, nowMs) {
  const row = getRow(ix, ref);
  if (!row) return '';
  const where = breadcrumb(ix, ref).slice(1, -1).map((n) => n.name).join(' › ');
  const expiry = row.expiry ? `${row.expiry}${expiryStatus(row, nowMs) === 'expired' ? ' (EXPIRED)' : ''}` : '';
  const hazards = parseHazards(row.hazard).tags.map((t) => t.replace(/_/g, ' ')).join(', ');
  return [
    row.label, row.cas && `CAS: ${row.cas}`, row.concentration && `Concentration: ${row.concentration}`,
    row.lot && `Lot: ${row.lot}`, expiry && `Expiry: ${expiry}`, hazards && `Hazards: ${hazards}`,
    row.owner && `Kept by: ${row.owner}`, where && `Location: ${where}`,
  ].filter(Boolean).join('\n');
}

/** An item's stock history, newest first. */
export function historyOf(data, contentId) {
  return (data.log ?? []).filter((l) => l.content_id === contentId && !l.deleted).sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}
