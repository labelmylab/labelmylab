// One room in the scene: its floor and the equipment standing on it, kept in step with the sheet data.
// Browsing: clicking equipment opens it and glides the camera in; clicking a drawer slides it out and shows its
// boxes; clicking a box lifts it out and opens the lid. Escape (or clicking the floor) closes things in reverse.
// Edit mode: pick something from the build bar to place it (green/red ghost), drag equipment to move it, R turns it.
// Nothing is written while dragging; one row is written on drop.
import * as THREE from 'three';
import { makeFloor, groundTarget } from './stage.js';
import { fitZoom } from './levels.js';
import { buildEquipment } from './equipment.js';
import { buildBox } from './boxview.js';
import { box, place, disposeTree } from './parts.js';
import { buildIndex } from '../model/store.js';
import { containerSlots, boxesIn, itemsIn, slotOfContent, boxLayout } from '../model/slots.js';
import { isValidPlacement, newEquipment, snap } from '../model/layout.js';
import { storageWarnings } from '../model/inventory.js';

/** First userData[key] found on the object or its ancestors, else null. */
function find(obj, key) {
  for (let o = obj; o; o = o.parent) if (o.userData[key] !== undefined) return o.userData[key];
  return null;
}
const size = (v, fallback) => (typeof v === 'number' && v > 0 ? v : fallback);
const GHOST_ID = '__ghost';

/**
 * hooks: { edit(tab, row), user(), up(), glideMs, liftRoof }
 * - edit / user: how edits leave the scene (the room never talks to the sheet itself)
 * - up: called when Escape is pressed with nothing left to close (goes up a level)
 * - glideMs / liftRoof: how the camera arrives and whether the roof lifts off (entering from the floor level)
 */
export function showRoom(stage, getData, roomId, hooks = {}) {
  const group = new THREE.Group();
  stage.root.add(group);
  const views = new Map();
  const pickHandlers = [];
  const selectHandlers = [];
  const popIds = new Set();
  let ix = buildIndex(getData());
  let floor = null;
  let floorKey = '';
  let room = null;
  let selected = null; // equipment id
  let hovered = null;
  let fitted = false;
  let focusSlot = null; // content id of the drawer/shelf that is slid out
  let selectedBox = null; // content id of the lifted box
  let boxSig = '';
  let editMode = false;
  let placing = null; // { slug, view, rot, pos, valid }
  let dragging = null; // { id, v, row, offset, rot, moved, pos, valid, ptr }
  let suppressClick = false;
  const boxViews = new Map();

  const dims = () => ({ w: size(room?.w, 6), d: size(room?.d, 4) });
  const fit = () => {
    const { w, d } = dims();
    return { cx: w / 2, cz: d / 2, zoom: fitZoom(w, d, 1.2, stage.aspect()) };
  };
  const slotCount = (equipmentId) => containerSlots(ix, equipmentId).length || 4;
  const user = () => hooks.user?.() ?? '';
  const othersExcept = (id) => [...views.values()].filter((v) => v.id !== id).map((v) => v.box());

  const signature = () =>
    boxesIn(ix, focusSlot).map((b) => `${b.id}:${b.label}:${itemsIn(ix, b.id).map((i) => i.id + i.updated_at).join(',')}`).join('|');

  function clearBoxes() {
    boxViews.forEach((b) => b.dispose());
    boxViews.clear();
    selectedBox = null;
    boxSig = '';
  }

  /** Put the focused drawer's boxes inside its tray, so they slide out with it. */
  function buildBoxes() {
    clearBoxes();
    const v = views.get(selected);
    const idx = v && focusSlot ? containerSlots(ix, selected).indexOf(focusSlot) : -1;
    const holder = idx >= 0 ? v.slotGroup(idx) : null;
    if (!holder || !v.slotInfo) { focusSlot = null; return; }
    const rows = boxesIn(ix, focusSlot);
    const { positions } = boxLayout(rows.length, v.slotInfo.innerW, v.slotInfo.innerD);
    rows.slice(0, positions.length).forEach((row, i) => {
      const b = buildBox(row, itemsIn(ix, row.id), stage.tweens, v.slotInfo.trayTop);
      b.group.position.x = positions[i].x;
      b.group.position.z = positions[i].z;
      holder.add(b.group);
      boxViews.set(row.id, b);
    });
    boxSig = signature();
  }

  /** Camera view that centres the equipment (at mid-height) on screen. */
  const equipmentView = (v) => ({
    ...groundTarget({ x: v.group.position.x, y: v.height / 2, z: v.group.position.z }, stage.view().yaw),
    zoom: 2.4,
  });
  const toEquipment = () => {
    const v = views.get(selected);
    return v ? stage.glideTo(equipmentView(v), 500) : Promise.resolve();
  };

  async function lowerBox() {
    const b = boxViews.get(selectedBox);
    selectedBox = null;
    await Promise.all([b?.setSelected(false), b && toEquipment()]);
  }

  async function closeContent() {
    await lowerBox();
    if (focusSlot !== null) {
      const v = views.get(selected);
      focusSlot = null;
      await v?.focus(null);
    }
    clearBoxes();
  }

  /** A drawer/shelf slides out and shows its boxes; a box (or something inside one) also lifts out and opens. */
  async function selectContent(id) {
    if (id == null) return closeContent();
    const v = views.get(selected);
    const slotId = v ? slotOfContent(ix, id) : null;
    const idx = slotId ? containerSlots(ix, selected).indexOf(slotId) : -1;
    if (idx < 0) return undefined;
    const target = boxViews.has(id) ? id : null;
    if (focusSlot !== slotId) {
      await lowerBox();
      focusSlot = slotId;
      buildBoxes();
      await v.focus(idx);
    }
    if (target && target !== selectedBox) {
      await lowerBox();
      selectedBox = target;
      const b = boxViews.get(target);
      const at = b.group.parent.localToWorld(b.liftedPosition()); // aim at where the box will end up
      await Promise.all([b.setSelected(true), stage.glideTo({ ...groundTarget(at, stage.view().yaw), zoom: 6 }, 500)]);
    } else if (!target) {
      await lowerBox();
    }
    return undefined;
  }

  async function select(id) {
    const next = views.has(id) ? id : null;
    if (next === selected) return;
    await closeContent();
    const prev = views.get(selected);
    selected = next;
    selectHandlers.forEach((fn) => fn(selected));
    const jobs = [];
    if (prev) jobs.push(prev.setOpen(false));
    const v = views.get(selected);
    if (v) jobs.push(stage.glideTo(equipmentView(v)), v.setOpen(true));
    else jobs.push(stage.glideTo(fit()));
    await Promise.all(jobs);
  }

  // ---- edit mode: placing and dragging -------------------------------------------------------------

  function cancelPlacing() {
    if (!placing) return;
    placing.view.dispose();
    placing = null;
    stage.markDirty();
  }

  /** `custom` is a custom item's own { name, archetype, w, d, h, color }; catalog items need nothing extra. */
  function startPlacing(slug, custom = {}) {
    cancelPlacing();
    const view = buildEquipment({ id: GHOST_ID, kind: slug, x: 0, z: 0, rot: 0, name: '', ...custom }, stage.tweens, 4);
    view.group.visible = false;
    group.add(view.group);
    placing = { slug, view, rot: 0, pos: null, valid: false, custom };
  }

  function showGhost(g, rot, valid, pos) {
    g.previewAt({ ...pos, rot });
    g.setGhost(valid ? 'valid' : 'invalid');
    stage.markDirty();
  }

  function refreshPlacing() {
    if (!placing?.pos) return;
    const { view, pos, rot } = placing;
    view.group.visible = true;
    placing.valid = isValidPlacement({ ...pos, rot, w: view.size.w, d: view.size.d }, othersExcept(GHOST_ID), dims());
    showGhost(view, rot, placing.valid, pos);
  }

  function refreshDrag() {
    const d = dragging;
    if (!d?.ptr) return;
    const g = stage.groundPoint(d.ptr.x, d.ptr.y);
    if (!g) return;
    d.pos = { x: snap(g.x + d.offset.x), z: snap(g.z + d.offset.z) };
    d.valid = isValidPlacement({ ...d.pos, rot: d.rot, w: d.v.size.w, d: d.v.size.d }, othersExcept(d.id), dims());
    showGhost(d.v, d.rot, d.valid, d.pos);
  }

  function setEditMode(on) {
    editMode = on;
    if (!on) {
      cancelPlacing();
      dragging?.v.reset();
      dragging = null;
    }
  }

  const myPanFilter = (e) => !(editMode && (placing || find(stage.pick(e.clientX, e.clientY), 'equipmentId')));
  stage.panFilter = myPanFilter;

  // ---- keeping the scene in step with the data -----------------------------------------------------

  /** The roof that hid the room from the floor view lifts off and fades away. */
  function liftRoof(w, d) {
    const roof = place(box(w + 0.3, 0.14, d + 0.3, '#dfe6ec', { outline: false }), w / 2, 2.6, d / 2);
    roof.material.transparent = true;
    group.add(roof);
    stage.tweens.add({
      duration: 800, from: 0, to: 1,
      onUpdate: (t) => { roof.position.y = 2.6 + 3.5 * t; roof.material.opacity = 1 - t; stage.markDirty(); },
    }).then(() => disposeTree(roof));
  }

  function update(data) {
    ix = buildIndex(data);
    room = data.rooms.find((r) => r.id === roomId && !r.deleted) ?? null;
    if (!room) return;
    const { w, d } = dims();
    if (`${w}x${d}` !== floorKey) {
      disposeTree(floor);
      floor = makeFloor(w, d);
      floor.add( // two low back walls give the room its corner
        place(box(w, 1.2, 0.1, '#e3e9ee'), w / 2, 0.6, -0.05),
        place(box(0.1, 1.2, d, '#e3e9ee'), -0.05, 0.6, d / 2),
      );
      group.add(floor);
      floorKey = `${w}x${d}`;
    }
    if (!fitted) {
      fitted = true;
      stage.glideTo(fit(), hooks.glideMs ?? 0);
      if (hooks.liftRoof) liftRoof(w, d);
    }

    const rows = data.equipment.filter((e) => e.room_id === roomId && !e.deleted);
    const ids = new Set(rows.map((r) => r.id));
    for (const [id, v] of views) {
      if (ids.has(id)) continue;
      if (selected === id) { selected = null; focusSlot = null; clearBoxes(); selectHandlers.forEach((fn) => fn(null)); }
      if (dragging?.id === id) dragging = null;
      v.dispose();
      views.delete(id);
    }
    for (const row of rows) {
      let v = views.get(row.id);
      const slots = slotCount(row.id);
      if (v && !v.sameModel(row, slots)) {
        if (selected === row.id) { focusSlot = null; clearBoxes(); } // the drawers were rebuilt under the boxes
        v.dispose();
        views.delete(row.id);
        v = null;
      }
      if (v) { if (dragging?.id !== row.id) v.setRow(row); continue; }
      v = buildEquipment(row, stage.tweens, slots);
      views.set(row.id, v);
      group.add(v.group);
      if (selected === row.id) v.setOpen(true);
      if (popIds.delete(row.id)) v.pop();
    }
    // equipment that breaks a storage-safety rule wears an amber marker (warnings only: nothing is blocked)
    const warnings = new Map();
    for (const w of storageWarnings(ix)) if (!warnings.has(w.equipmentId)) warnings.set(w.equipmentId, w.message);
    for (const [id, v] of views) v.setWarning(warnings.get(id) ?? null);
    if (focusSlot && signature() !== boxSig) {
      const keep = selectedBox;
      buildBoxes();
      if (keep && boxViews.has(keep)) { selectedBox = keep; boxViews.get(keep).setSelected(true); }
    }
    if (placing) refreshPlacing();
    stage.markDirty();
  }

  // ---- pointer and keyboard ------------------------------------------------------------------------

  const canvas = document.getElementById('stage');
  /** Point the placement ghost at the floor spot under a pointer event (also on a tap with no earlier move). */
  const aimGhost = (e) => {
    const g = stage.groundPoint(e.clientX, e.clientY);
    if (!g) return;
    placing.pos = { x: snap(g.x), z: snap(g.z) };
    refreshPlacing();
  };
  const onDown = (e) => {
    if (placing) { aimGhost(e); return; }
    if (!editMode || e.button !== 0) return;
    const id = find(stage.pick(e.clientX, e.clientY), 'equipmentId');
    const v = views.get(id);
    const g = v && stage.groundPoint(e.clientX, e.clientY);
    if (!g) return;
    const row = getData().equipment.find((r) => r.id === id);
    const start = { x: v.group.position.x, z: v.group.position.z };
    dragging = { id, v, row, start, offset: { x: start.x - g.x, z: start.z - g.z }, rot: Number(row?.rot) || 0, moved: false, pos: null, valid: true, ptr: null };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* the pointer already ended; the drag simply ends with it */ }
  };
  const onMove = (e) => {
    if (placing) { aimGhost(e); return; }
    if (dragging) {
      dragging.ptr = { x: e.clientX, y: e.clientY };
      refreshDrag();
      const { start, pos } = dragging;
      if (pos && Math.hypot(pos.x - start.x, pos.z - start.z) > 0.03) dragging.moved = true;
      return;
    }
    const id = e.buttons ? hovered : find(stage.pick(e.clientX, e.clientY), 'equipmentId');
    if (id === hovered) return;
    views.get(hovered)?.setHover(false);
    hovered = id;
    views.get(hovered)?.setHover(true);
    stage.markDirty();
  };
  const onUp = (e) => {
    if (placing) {
      aimGhost(e);
      if (placing.valid && placing.pos) {
        const row = newEquipment(placing.slug, roomId, { ...placing.pos, rot: placing.rot }, user(), undefined, placing.custom);
        popIds.add(row.id);
        hooks.edit?.('equipment', row);
        cancelPlacing();
      }
      return;
    }
    if (dragging) {
      const d = dragging;
      dragging = null;
      if (d.moved) {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
        if (d.valid && d.pos) {
          d.v.setGhost(null);
          hooks.edit?.('equipment', { ...d.row, x: d.pos.x, z: d.pos.z, rot: d.rot });
        } else {
          d.v.reset();
        }
        return;
      }
      d.v.reset();
    }
    if (stage.justDragged || suppressClick) return;
    const obj = stage.pick(e.clientX, e.clientY);
    const equipmentId = find(obj, 'equipmentId');
    const boxId = find(obj, 'contentId');
    const slotIndex = find(obj, 'slotIndex');
    pickHandlers.forEach((fn) => fn(equipmentId));
    if (boxId != null && selected && boxViews.has(boxId)) selectContent(boxId);
    else if (slotIndex != null && equipmentId === selected) {
      const slot = containerSlots(ix, selected)[slotIndex];
      if (slot) selectContent(slot);
    } else select(equipmentId);
  };
  const onKey = (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === 'Escape') {
      if (placing) cancelPlacing();
      else if (dragging) { dragging.v.reset(); dragging = null; }
      else if (selectedBox) lowerBox();
      else if (focusSlot) closeContent();
      else if (selected) select(null);
      else hooks.up?.();
    } else if (e.key === 'r' || e.key === 'R') {
      if (placing) { placing.rot = (placing.rot + 90) % 360; refreshPlacing(); }
      else if (dragging) { dragging.rot = (dragging.rot + 90) % 360; refreshDrag(); }
    }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  window.addEventListener('keydown', onKey);
  const stopFrames = stage.onFrame((dt, now) => {
    let busy = false;
    for (const v of views.values()) busy = v.tick(now, stage.reduced()) || busy;
    return busy;
  });

  update(getData());

  return {
    update,
    select,
    selectContent,
    setEditMode,
    startPlacing,
    cancelPlacing,
    isEditMode: () => editMode,
    onPick: (fn) => { pickHandlers.push(fn); },
    /** Called with the selected equipment id (or null) whenever the selection changes. */
    onSelect: (fn) => { selectHandlers.push(fn); },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
      if (stage.panFilter === myPanFilter) stage.panFilter = null;
      stopFrames();
      cancelPlacing();
      clearBoxes();
      views.forEach((v) => v.dispose());
      views.clear();
      disposeTree(floor);
      group.removeFromParent();
    },
  };
}
