// Where the user is in the place tree (campus > building > floor > room) and how they move: clicking a block drills
// in, Esc / the back button goes up, the last place is remembered per sheet, and a deleted place climbs to its nearest
// surviving parent. In edit mode, rooms can be dragged around their floor. The pure helpers are tested; createNav()
// wires them to the scene.
import { buildIndex, getRow, childrenOf, breadcrumb } from './model/store.js';
import { showCampus, showBuilding, showFloor, fadeGroup } from './scene/levels.js';
import { setOutline, tintOutline } from './scene/parts.js';
import { snap } from './model/layout.js';
import { moveRoom, roomsOverlap } from './model/places.js';

const CAMPUS = { kind: 'campus' };
const key = (sheetId) => `labelmylab-place-${sheetId}`;
const exists = (ix, ref) => ref.kind === 'campus' || getRow(ix, ref) !== null;

export function remember(storage, sheetId, ref) {
  try { storage.setItem(key(sheetId), JSON.stringify(ref)); } catch { /* remembering is a convenience */ }
}

function recall(storage, sheetId) {
  try {
    const ref = JSON.parse(storage.getItem(key(sheetId)));
    return ref && typeof ref.kind === 'string' ? ref : null;
  } catch {
    return null;
  }
}

/** The first room of the ground floor (the floor closest to level 0) of the first building that has one. */
function firstRoom(ix) {
  for (const b of childrenOf(ix, CAMPUS)) {
    const floors = [...childrenOf(ix, { kind: 'building', id: b.id })].sort((x, y) => Math.abs(x.level ?? 0) - Math.abs(y.level ?? 0));
    for (const f of floors) {
      const room = childrenOf(ix, { kind: 'floor', id: f.id })[0];
      if (room) return { kind: 'room', id: room.id };
    }
  }
  return null;
}

/** Where to open: the remembered place for this sheet if it still exists, else the first room, else the campus. */
export function landing(storage, sheetId, ix) {
  const last = recall(storage, sheetId);
  if (last && exists(ix, last)) return last;
  return firstRoom(ix) ?? CAMPUS;
}

/** Refs from the campus down to `ref`. */
export const trailRefs = (ix, ref) => breadcrumb(ix, ref).map((n) => (n.kind === 'campus' ? CAMPUS : { kind: n.kind, id: n.id }));

/** The deepest place in the remembered trail that still exists (deleted rows are gone from the index, so the trail is needed). */
export function fallbackPlace(ix, trail) {
  for (let i = trail.length - 1; i >= 0; i--) if (exists(ix, trail[i])) return trail[i];
  return CAMPUS;
}

const nodeWith = (obj, k) => {
  for (let o = obj; o; o = o.parent) if (o.userData[k] !== undefined) return o;
  return null;
};
const find = (obj, k) => nodeWith(obj, k)?.userData[k] ?? null;

/**
 * makeRoom(roomId, { glideMs, liftRoof }) builds the room view (showRoom); onChange(ref, trail, roomView|null) fires
 * after every move so the UI (breadcrumb, panel) can follow. edit(tab, row) and warn(message) are how dragging a room
 * on the floor level writes its new spot and mentions an overlap.
 */
export function createNav({ stage, getData, sheetId, storage, makeRoom, onChange, edit, warn }) {
  let ix = buildIndex(getData());
  let current = null;
  let trail = [CAMPUS];
  let level = null; // { ref, view?, room?, dispose() }
  let hovered = null;
  let editMode = false;
  let drag = null; // a room being dragged on the floor level
  let suppressClick = false;
  const canvas = document.getElementById('stage');

  /** On the floor level in edit mode a press on a room drags it instead of panning the camera. */
  const navFilter = (e) => !(editMode && level?.ref.kind === 'floor' && find(stage.pick(e.clientX, e.clientY), 'ref')?.kind === 'room');

  function build(ref, from, instant) {
    const now = Date.now();
    if (ref.kind === 'room') {
      const room = makeRoom(ref.id, { liftRoof: !instant && from?.kind === 'floor', glideMs: instant ? 0 : 600 });
      return { ref, room, dispose: () => room.dispose() };
    }
    const view = ref.kind === 'campus' ? showCampus(stage, ix, now)
      : ref.kind === 'building' ? showBuilding(stage, ix, ref.id, now)
        : showFloor(stage, ix, ref.id, now);
    return { ref, view, dispose: () => view.dispose() };
  }

  async function go(ref, { instant = false } = {}) {
    if (!exists(ix, ref)) ref = fallbackPlace(ix, trail);
    let old = level;
    if (old?.room) { old.dispose(); old = null; } // a room owns the pointer and keys; never run two at once
    const from = current;
    hovered = null;
    drag = null;
    level = build(ref, from, instant);
    if (ref.kind === 'floor') stage.panFilter = navFilter;
    else if (stage.panFilter === navFilter) stage.panFilter = null;
    current = ref;
    trail = trailRefs(ix, ref);
    remember(storage, sheetId, ref);
    const jobs = [];
    if (level.view) jobs.push(fadeGroup(stage.tweens, level.view.group, 0, 1, instant ? 0 : 450));
    if (old) jobs.push(instant ? Promise.resolve(old.dispose()) : fadeGroup(stage.tweens, old.view.group, 1, 0, 250).then(() => old.dispose()));
    if (level.view?.target) jobs.push(stage.glideTo(level.view.target, instant ? 0 : 600));
    onChange?.(ref, trail, level.room ?? null);
    await Promise.all(jobs);
  }

  const up = () => (trail.length > 1 ? go(trail[trail.length - 2]) : Promise.resolve());

  const onDown = (e) => {
    if (!editMode || level?.ref.kind !== 'floor' || e.button !== 0) return;
    const node = nodeWith(stage.pick(e.clientX, e.clientY), 'ref');
    const g = node?.userData.ref.kind === 'room' && stage.groundPoint(e.clientX, e.clientY);
    const row = g && getData().rooms.find((r) => r.id === node.userData.ref.id);
    if (!row) return;
    const start = { x: node.position.x, z: node.position.z };
    drag = { node, row, start, offset: { x: start.x - g.x, z: start.z - g.z }, moved: false, next: null, overlap: false };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer already ended */ }
  };

  const othersOverlap = (d) =>
    getData().rooms.some((r) => !r.deleted && r.floor_id === d.row.floor_id && r.id !== d.row.id
      && roomsOverlap({ x: d.next.x, z: d.next.z, w: d.row.w, d: d.row.d }, { x: r.x || 0, z: r.z || 0, w: r.w, d: r.d }));

  const onMove = (e) => {
    if (drag) {
      const g = stage.groundPoint(e.clientX, e.clientY);
      if (!g) return;
      drag.next = { x: Math.max(0, snap(g.x + drag.offset.x, 0.25)), z: Math.max(0, snap(g.z + drag.offset.z, 0.25)) };
      drag.node.position.set(drag.next.x, 0, drag.next.z);
      drag.moved = drag.moved || Math.hypot(drag.next.x - drag.start.x, drag.next.z - drag.start.z) > 0.1;
      drag.overlap = othersOverlap(drag);
      tintOutline(drag.node, drag.overlap ? 0xd19a1f : 0x2e9d5b); // amber: allowed, but the rooms overlap
      stage.markDirty();
      return;
    }
    if (!level?.view) return;
    const node = e.buttons ? hovered : nodeWith(stage.pick(e.clientX, e.clientY), 'ref');
    if (node === hovered) return;
    if (hovered) setOutline(hovered, false);
    hovered = node;
    if (hovered) setOutline(hovered, true);
    stage.markDirty();
  };

  const onUp = (e) => {
    if (drag) {
      const d = drag;
      drag = null;
      tintOutline(d.node, null);
      if (d.moved && d.next) {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        edit?.('rooms', moveRoom(d.row, d.next, ''));
        if (d.overlap) warn?.('Those rooms now overlap. Move one if that was not intended.');
        return;
      }
      d.node.position.set(d.start.x, 0, d.start.z);
    }
    if (!level?.view || stage.justDragged || suppressClick) return;
    const ref = find(stage.pick(e.clientX, e.clientY), 'ref');
    if (ref) go(ref);
  };

  const onKey = (e) => {
    if (e.key === 'Escape' && level?.view && !(e.target instanceof HTMLInputElement)) up();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);

  return {
    start: () => go(landing(storage, sheetId, ix), { instant: true }),
    go,
    up,
    current: () => current,
    trail: () => trail,
    room: () => level?.room ?? null,
    setEditMode(on) {
      editMode = on;
      if (!on && drag) { drag.node.position.set(drag.start.x, 0, drag.start.z); drag = null; }
    },
    update(data) {
      ix = buildIndex(data);
      if (!current) return;
      if (!exists(ix, current)) { go(fallbackPlace(ix, trail)); return; }
      trail = trailRefs(ix, current);
      if (level.room) level.room.update(data);
      else if (!drag) level.view.update(ix, Date.now());
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
      if (stage.panFilter === navFilter) stage.panFilter = null;
      level?.dispose();
      level = null;
    },
  };
}
