// Read-only index over the sheet data: the place tree (campus > building > floor > room > equipment > contents),
// roll-ups, search, delete rule and orphan detection. Pure and cycle-safe: hand-edited sheets must never hang or throw.
import { effectiveStatus } from './status.js';
import { resolveKind } from '../catalog/catalog.js';

const TABLE = { building: 'buildings', floor: 'floors', room: 'rooms', equipment: 'equipment', content: 'contents' };
const KINDS = Object.keys(TABLE);
const CAMPUS = { kind: 'campus' };
const keyOf = (ref) => (ref.kind === 'campus' ? 'campus' : `${ref.kind}:${ref.id}`);
const nameOf = (kind, row) => (kind === 'content' ? row.label : row.name) || '';

const num = (v) => v ?? Infinity;
const by = (f) => (a, b) => (num(f(a)) === num(f(b)) ? 0 : num(f(a)) < num(f(b)) ? -1 : 1);
const byPosition = by((r) => r.position);
const byLevel = by((r) => r.level);
const byName = (a, b) => String(a.name).localeCompare(String(b.name));

function parentRef(kind, row) {
  switch (kind) {
    case 'building': return CAMPUS;
    case 'floor': return { kind: 'building', id: row.building_id };
    case 'room': return { kind: 'floor', id: row.floor_id };
    case 'equipment': return { kind: 'room', id: row.room_id };
    default: return row.parent_id ? { kind: 'content', id: row.parent_id } : { kind: 'equipment', id: row.equipment_id };
  }
}

export function buildIndex(data) {
  const rows = {};
  for (const kind of KINDS) {
    rows[kind] = new Map();
    for (const r of data[TABLE[kind]] ?? []) if (!r.deleted) rows[kind].set(r.id, r);
  }
  const exists = (ref) => ref.kind === 'campus' || rows[ref.kind].has(ref.id);

  const kids = new Map();
  const orphanRefs = [];
  for (const kind of KINDS) {
    for (const row of rows[kind].values()) {
      const p = parentRef(kind, row);
      if (!exists(p)) { orphanRefs.push({ kind, id: row.id }); continue; }
      const k = keyOf(p);
      if (!kids.has(k)) kids.set(k, []);
      kids.get(k).push(row);
    }
  }
  // contents that sit in a parent_id loop (a -> b -> a) are orphans too
  for (const c of rows.content.values()) {
    const seen = new Set();
    let cur = c;
    while (cur.parent_id && rows.content.has(cur.parent_id) && !seen.has(cur.parent_id)) {
      if (cur.parent_id === c.id) { orphanRefs.push({ kind: 'content', id: c.id }); break; }
      seen.add(cur.parent_id);
      cur = rows.content.get(cur.parent_id);
    }
  }
  for (const [k, list] of kids) {
    list.sort(k === 'campus' ? byPosition : k.startsWith('building:') ? byLevel : k.startsWith('room:') ? byName : byPosition);
  }

  const ix = { rows, kids, orphanRefs, eqAnc: new Map() };
  for (const e of rows.equipment.values()) {
    const room = rows.room.get(e.room_id);
    const floor = room && rows.floor.get(room.floor_id);
    const building = floor && rows.building.get(floor.building_id);
    if (building) ix.eqAnc.set(e.id, { row: e, room: room.id, floor: floor.id, building: building.id });
  }
  return ix;
}

export function getRow(ix, ref) {
  return ref.kind === 'campus' ? null : ix.rows[ref.kind]?.get(ref.id) ?? null;
}

export function childrenOf(ix, ref) {
  return ix.kids.get(keyOf(ref)) ?? [];
}

export function blockers(ix, ref) {
  return childrenOf(ix, ref).length;
}

export function orphans(ix) {
  return ix.orphanRefs.slice();
}

/** Ancestors from the top down, ending at the node itself. `broken` is true if the chain does not reach campus. */
function chain(ix, ref) {
  const nodes = [];
  const seen = new Set();
  let cur = ref;
  let broken = false;
  while (cur.kind !== 'campus') {
    const k = keyOf(cur);
    const row = getRow(ix, cur);
    if (!row || seen.has(k)) { broken = true; break; }
    seen.add(k);
    nodes.unshift({ kind: cur.kind, id: cur.id, name: nameOf(cur.kind, row) });
    cur = parentRef(cur.kind, row);
  }
  return { nodes, broken };
}

/** The room and equipment around a thing (null for an orphan): what the UI needs to jump to it. */
export function locate(ix, ref) {
  const { nodes, broken } = chain(ix, ref);
  const idOf = (kind) => (broken ? null : nodes.find((n) => n.kind === kind)?.id ?? null);
  return { ref, roomId: idOf('room'), equipmentId: idOf('equipment') };
}

/** True when the row exists and its whole chain up to the campus is intact (not an orphan). */
export function isPlaced(ix, ref) {
  return getRow(ix, ref) !== null && !chain(ix, ref).broken;
}

export function breadcrumb(ix, ref) {
  return [{ kind: 'campus', name: 'Campus' }, ...chain(ix, ref).nodes];
}

export function rollup(ix, ref, nowMs) {
  const out = { running: 0, done: 0 };
  for (const a of ix.eqAnc.values()) {
    const inside = ref.kind === 'campus' || (ref.kind === 'equipment' ? a.row.id === ref.id : a[ref.kind] === ref.id);
    if (!inside || !resolveKind(a.row).runs) continue; // storage never counts as running
    const s = effectiveStatus(a.row, nowMs);
    if (s === 'running' || s === 'done') out[s]++;
  }
  return out;
}

export function search(ix, query, limit = 50) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  for (const kind of KINDS) {
    for (const row of ix.rows[kind].values()) {
      const name = nameOf(kind, row).toLowerCase();
      let score = name.startsWith(q) ? 0 : name.includes(q) ? 1 : 3;
      if (score === 3 && !`${row.notes ?? ''} ${row.owner ?? ''}`.toLowerCase().includes(q)) continue;
      hits.push({ kind, row, score });
    }
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map(({ kind, row }) => {
    const { nodes, broken } = chain(ix, { kind, id: row.id });
    const path = nodes.map((n) => n.name);
    const find = (k) => nodes.find((n) => n.kind === k)?.id ?? null;
    return {
      ref: { kind, id: row.id },
      path: broken ? ['Unplaced', ...path] : path,
      roomId: broken ? null : find('room'),
      equipmentId: broken ? null : find('equipment'),
    };
  });
}
