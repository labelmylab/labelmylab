// Pure edits: each takes rows and returns a new, stamped row. The UI hands the result to sync.edit; nothing here
// touches the network or the DOM.
import { blankRow, newId, nowIso } from './schema.js';
import { parseHazards } from './inventory.js';

export const CONTENT_TYPES = ['shelf', 'rack', 'drawer', 'box', 'item'];
const stamp = (row, user, now) => ({ ...row, updated_at: now, updated_by: user });

function toQuantity(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new TypeError(`not a number: ${v}`);
  if (n < 0) throw new RangeError('quantity cannot be negative');
  return n;
}

function toTemperature(v) {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === '') return null;
  const n = Number(s);
  if (!Number.isFinite(n)) throw new TypeError(`not a temperature: ${v}`);
  return n;
}

/** A new contents row inside `parent_id` (or directly in the equipment when blank), last among its siblings.
 *  Boxes and items are things people keep, so they record who kept them (owner) unless told otherwise. */
export function addContent(data, { equipment_id, parent_id = '', type, label, owner }, user, now = nowIso()) {
  if (!CONTENT_TYPES.includes(type)) throw new RangeError(`unknown type: ${type}`);
  const name = String(label ?? '').trim();
  if (!name) throw new RangeError('a label is required');
  const contents = data.contents ?? [];
  if (parent_id) {
    const parent = contents.find((c) => c.id === parent_id && !c.deleted);
    if (!parent) throw new RangeError(`parent not found: ${parent_id}`);
    if (parent.type === 'item') throw new RangeError('an item cannot contain anything');
  }
  const siblings = contents.filter((c) => !c.deleted && c.equipment_id === equipment_id && (c.parent_id || '') === parent_id);
  const position = siblings.reduce((m, c) => Math.max(m, c.position ?? 0), 0) + 1;
  const keeper = owner ?? (type === 'box' || type === 'item' ? user : '');
  return { ...blankRow('contents'), id: newId(), equipment_id, parent_id, type, label: name, owner: keeper, position, updated_at: now, updated_by: user };
}

const CONTENT_TEXT = ['label', 'notes', 'owner', 'unit', 'cas', 'concentration', 'lot', 'supplier', 'catalog_no', 'sds_url'];
const CHOICES = { category: ['chemical', 'reagent', 'sample', 'consumable', 'other'], state: ['solid', 'liquid', 'gas', 'solution'] };
const PATTERNS = { slot: /^[A-Za-z]\d{1,2}$/, grid: /^\d{1,2}x\d{1,2}$/ };

function validDate(s) {
  const t = Date.parse(`${s}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

/**
 * patch may carry any of: label, notes, owner, unit, quantity, min_qty, category, state, cas, concentration, lot, supplier,
 * catalog_no, received, expiry, hazard, sds_url, slot, grid. Anything else is ignored; values the sheet could not hold
 * (a bad date, an unknown hazard, a negative amount) are refused rather than saved.
 */
export function updateContent(row, patch, user, now = nowIso()) {
  const next = { ...row };
  for (const key of CONTENT_TEXT) if (key in patch) next[key] = String(patch[key] ?? '');
  if ('label' in patch && !next.label.trim()) throw new RangeError('a label is required');
  for (const key of ['quantity', 'min_qty']) if (key in patch) next[key] = toQuantity(patch[key]);
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if (!(key in patch)) continue;
    const v = String(patch[key] ?? '').trim().toLowerCase();
    if (v && !allowed.includes(v)) throw new RangeError(`${key} must be one of: ${allowed.join(', ')}`);
    next[key] = v;
  }
  for (const key of ['received', 'expiry']) {
    if (!(key in patch)) continue;
    const v = String(patch[key] ?? '').trim();
    if (v && !validDate(v)) throw new RangeError(`${key} should look like 2026-12-31`);
    next[key] = v;
  }
  for (const [key, pattern] of Object.entries(PATTERNS)) {
    if (!(key in patch)) continue;
    const v = String(patch[key] ?? '').trim();
    if (v && !pattern.test(v)) throw new RangeError(`${key} is not in the right shape`);
    next[key] = key === 'slot' ? v.toUpperCase() : v;
  }
  if ('hazard' in patch) {
    const { tags, unknown } = parseHazards(patch.hazard);
    if (unknown.length) throw new RangeError(`unknown hazard: ${unknown[0]}`);
    next.hazard = tags.join(',');
  }
  return stamp(next, user, now);
}

/** patch may carry name, notes, owner, temp_c; anything else is ignored. */
export function updateEquipment(row, patch, user, now = nowIso()) {
  const next = { ...row };
  for (const key of ['name', 'notes', 'owner']) if (key in patch) next[key] = String(patch[key] ?? '');
  if ('temp_c' in patch) next.temp_c = toTemperature(patch.temp_c);
  return stamp(next, user, now);
}

export const softDelete = (row, user, now = nowIso()) => stamp({ ...row, deleted: true }, user, now);

/** Start a run. The end must be a real time after `now`. */
export function startRun(eq, { label, runUser, endIso }, editor, now = nowIso()) {
  const end = Date.parse(endIso);
  if (!Number.isFinite(end) || end <= Date.parse(now)) throw new RangeError('the end time must be a valid time in the future');
  return stamp({ ...eq, status: 'running', running_label: label ?? '', run_user: runUser || editor, run_start: now, run_end: endIso }, editor, now);
}

export const finishRun = (eq, user, now = nowIso()) =>
  stamp({ ...eq, status: 'idle', running_label: '', run_user: '', run_start: '', run_end: '' }, user, now);
