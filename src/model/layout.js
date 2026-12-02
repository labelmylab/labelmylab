// Floor-plan geometry for placing equipment: snapping, footprints, bounds, overlap, and the rows that placing or
// moving equipment produces. Positions are the centre of the footprint in metres from the room's back-left corner.
import { resolveKind } from '../catalog/catalog.js';
import { blankRow, newId, nowIso } from './schema.js';

const EPS = 1e-9;

export const snap = (v, step = 0.05) => Number((Math.round(v / step) * step + 0).toFixed(6)) + 0; // "+ 0" turns -0 into 0

/** Width and depth on the floor after turning by rotDeg (quarter turns swap them). */
export function footprint(w, d, rotDeg) {
  const r = ((rotDeg % 180) + 180) % 180;
  return r === 90 ? { w: d, d: w } : { w, d };
}

/** The nearest centre that keeps the whole footprint inside the room (centred if it is bigger than the room). */
export function clampToRoom(pos, size, rotDeg, room) {
  const f = footprint(size.w, size.d, rotDeg);
  const fit = (v, half, max) => (max < 2 * half ? max / 2 : Math.min(Math.max(v, half), max - half));
  return { x: fit(pos.x, f.w / 2, room.w), z: fit(pos.z, f.d / 2, room.d) };
}

/** a and b are { x, z, w, d, rot }. Touching edges do not overlap. */
export function overlaps(a, b) {
  const fa = footprint(a.w, a.d, a.rot ?? 0);
  const fb = footprint(b.w, b.d, b.rot ?? 0);
  return Math.abs(a.x - b.x) < (fa.w + fb.w) / 2 - EPS && Math.abs(a.z - b.z) < (fa.d + fb.d) / 2 - EPS;
}

export function isValidPlacement(cand, others, room) {
  const at = clampToRoom(cand, cand, cand.rot ?? 0, room);
  if (Math.abs(at.x - cand.x) > EPS || Math.abs(at.z - cand.z) > EPS) return false;
  return !others.some((o) => overlaps(cand, o));
}

/**
 * A new idle equipment row. Size and colour are left blank so the catalog supplies them, unless `custom` carries a
 * custom item's own name, archetype, size and colour.
 */
export function newEquipment(slug, roomId, pos, user, now = nowIso(), custom = {}) {
  const kind = resolveKind({ kind: slug });
  const own = Object.fromEntries(['name', 'archetype', 'w', 'd', 'h', 'color'].filter((k) => custom[k] != null).map((k) => [k, custom[k]]));
  return {
    ...blankRow('equipment'),
    id: newId(), room_id: roomId, kind: slug, name: kind.name,
    x: snap(pos.x), z: snap(pos.z), rot: pos.rot ?? 0,
    status: 'idle', updated_at: now, updated_by: user,
    ...own,
  };
}

/** Turn a quarter clockwise, nudging it back inside the room if the turned footprint would stick out. */
export function rotateEquipment(eq, room, user, now = nowIso()) {
  const k = resolveKind(eq);
  const rot = (((eq.rot ?? 0) + 90) % 360 + 360) % 360;
  const at = clampToRoom({ x: eq.x, z: eq.z }, k, rot, room);
  return { ...eq, rot, x: snap(at.x), z: snap(at.z), updated_at: now, updated_by: user };
}

/** Same equipment in another room: keeps its spot if it fits there, otherwise goes to the middle. */
export function moveToRoom(eq, room, user, now = nowIso()) {
  const k = resolveKind(eq);
  const f = footprint(k.w, k.d, eq.rot ?? 0);
  const fits = eq.x - f.w / 2 >= -EPS && eq.x + f.w / 2 <= room.w + EPS && eq.z - f.d / 2 >= -EPS && eq.z + f.d / 2 <= room.d + EPS;
  const spot = fits ? {} : { x: snap(room.w / 2), z: snap(room.d / 2) };
  return { ...eq, ...spot, room_id: room.id, updated_at: now, updated_by: user };
}
