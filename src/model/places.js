// Edits to the place tree (buildings, floors, rooms): add, rename, move, resize, and delete with everything inside.
// Pure: each returns new stamped rows for sync.edit to write.
import { blankRow, newId, nowIso } from './schema.js';
import { buildIndex, childrenOf, getRow, blockers } from './store.js';
import { softDelete } from './edit.js';
import { moveToRoom, snap } from './layout.js';

const STEP = 0.25; // rooms move and resize in quarter metres
const EPS = 1e-9;
const stamp = (row, user, now) => ({ ...row, updated_at: now, updated_by: user });
const live = (rows = []) => rows.filter((r) => !r.deleted);
const nameOf = (name) => {
  const n = String(name ?? '').trim();
  if (!n) throw new RangeError('a name is required');
  return n;
};
const maxOf = (rows, key) => rows.reduce((m, r) => Math.max(m, r[key] ?? 0), 0);
const dimension = (v) => Math.max(1, snap(Number(v) || 0, STEP));

export function addBuilding(data, name, user, now = nowIso()) {
  const position = maxOf(live(data.buildings), 'position') + 1;
  return stamp({ ...blankRow('buildings'), id: newId(), name: nameOf(name), position }, user, now);
}

/** The next level above the highest floor of the building (0 for its first floor). */
export function addFloor(data, buildingId, name, user, now = nowIso()) {
  if (!live(data.buildings).some((b) => b.id === buildingId)) throw new RangeError('building not found');
  const floors = live(data.floors).filter((f) => f.building_id === buildingId);
  const level = floors.length ? Math.max(...floors.map((f) => f.level ?? 0)) + 1 : 0;
  return stamp({ ...blankRow('floors'), id: newId(), building_id: buildingId, name: nameOf(name), level }, user, now);
}

export function roomsOverlap(a, b) {
  return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.z < b.z + b.d - EPS && b.z < a.z + a.d - EPS;
}

/** A new room on the floor, at the first free spot along its back wall (quarter-metre steps). */
export function addRoom(data, floorId, { name, w, d }, user, now = nowIso()) {
  if (!live(data.floors).some((f) => f.id === floorId)) throw new RangeError('floor not found');
  const rooms = live(data.rooms).filter((r) => r.floor_id === floorId);
  const size = { w: dimension(w), d: dimension(d) };
  const others = rooms.map((r) => ({ x: r.x || 0, z: r.z || 0, w: r.w > 0 ? r.w : 6, d: r.d > 0 ? r.d : 4 }));
  let x = 0;
  while (x < 10000 && others.some((o) => roomsOverlap({ x, z: 0, ...size }, o))) x += STEP;
  const position = maxOf(rooms, 'position') + 1;
  return stamp({ ...blankRow('rooms'), id: newId(), floor_id: floorId, name: nameOf(name), x, z: 0, ...size, position }, user, now);
}

export const renamePlace = (row, name, user, now = nowIso()) => stamp({ ...row, name: nameOf(name) }, user, now);

export const moveRoom = (room, { x, z }, user, now = nowIso()) =>
  stamp({ ...room, x: Math.max(0, snap(x, STEP)), z: Math.max(0, snap(z, STEP)) }, user, now);

export const resizeRoom = (room, { w, d }, user, now = nowIso()) =>
  stamp({ ...room, w: dimension(w), d: dimension(d) }, user, now);

/** A place may be deleted outright only when nothing live is inside it. */
export const deleteAllowed = (ix, ref) => blockers(ix, ref) === 0;

const CHILD = { building: 'floor', floor: 'room', room: 'equipment', equipment: 'content', content: 'content' };
const TAB = { building: 'buildings', floor: 'floors', room: 'rooms', equipment: 'equipment', content: 'contents' };

/** Every live row under `ref` (and `ref` itself) as soft-deleted rows ready to write: [{ tab, row }]. */
export function cascadeDelete(data, ref, user, now = nowIso()) {
  const ix = buildIndex(data);
  const out = [];
  const walk = (r) => {
    const row = getRow(ix, r);
    if (!row) return;
    for (const child of childrenOf(ix, r)) walk({ kind: CHILD[r.kind], id: child.id });
    out.push({ tab: TAB[r.kind], row: softDelete(row, user, now) });
  };
  walk(ref);
  return out;
}

/** Every live machine in a room, moved to another room (each keeps its spot if it fits there). */
export const moveAllEquipment = (data, fromRoomId, toRoom, user, now = nowIso()) =>
  live(data.equipment).filter((e) => e.room_id === fromRoomId).map((e) => moveToRoom(e, toRoom, user, now));
