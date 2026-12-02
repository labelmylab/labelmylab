// The zoomed-out levels of the 2.5D scene: campus (buildings as blocks), building (floors stacked and eased apart),
// floor (rooms as walled boxes with the roof off). Each show*() returns { group, target, update(ix, now), dispose() };
// clicking something tagged userData.ref drills in (nav.js handles the click). Badges are computed from the data
// every time; nothing extra is stored.
import * as THREE from 'three';
import { box, place, disposeTree } from './parts.js';
import { labelSprite } from './labels.js';
import { makeFloor, groundTarget } from './stage.js';
import { childrenOf, locate, rollup } from '../model/store.js';
import { attention } from '../model/inventory.js';

export const STOREY = 3.2; // metres between floors
const GAP = 1.2; // extra vertical gap when a building's floors ease apart
const DEFAULT = { w: 6, d: 4 };
const PASTELS = ['#cfe3f4', '#f4dfcf', '#d7efd8', '#efd7ef', '#f2efc4', '#d4eeee'];
const positive = (v, fallback) => (typeof v === 'number' && v > 0 ? v : fallback);

/** Bounding box of a floor's rooms (a default footprint when it has none). */
export function floorExtent(ix, floorId) {
  const rooms = childrenOf(ix, { kind: 'floor', id: floorId });
  if (!rooms.length) return { ...DEFAULT };
  let w = 0;
  let d = 0;
  for (const r of rooms) {
    w = Math.max(w, (r.x || 0) + positive(r.w, DEFAULT.w));
    d = Math.max(d, (r.z || 0) + positive(r.d, DEFAULT.d));
  }
  return { w, d };
}

export function buildingExtent(ix, buildingId) {
  const floors = childrenOf(ix, { kind: 'building', id: buildingId });
  let w = 0;
  let d = 0;
  for (const f of floors) {
    const e = floorExtent(ix, f.id);
    w = Math.max(w, e.w);
    d = Math.max(d, e.d);
  }
  return floors.length ? { w, d, levels: floors.length } : { ...DEFAULT, levels: 0 };
}

/** Camera zoom that fits a w x d footprint of height h on a screen of the given aspect, seen isometrically. */
export function fitZoom(w, d, h = 0, aspect = 1.2) {
  const byWidth = (10 * aspect) / Math.max((w + d) * 0.8, 0.1);
  const byHeight = 10 / Math.max((w + d) * 0.45 + h * 0.85, 0.1);
  return Math.min(2.5, Math.max(0.15, 0.85 * Math.min(byWidth, byHeight))); // 15% breathing room
}

/** Fade every material under a group between two opacities (a tween; instant under reduced motion). */
export function fadeGroup(tweens, group, from, to, ms = 450) {
  const mats = new Map();
  group.traverse((o) => {
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m && !mats.has(m)) mats.set(m, { opacity: m.opacity, transparent: m.transparent });
    }
  });
  mats.forEach((_, m) => { m.transparent = true; });
  return tweens.add({
    duration: ms, from, to,
    onUpdate: (v) => {
      mats.forEach((base, m) => { m.opacity = base.opacity * v; });
      if (v === to && to === 1) mats.forEach((base, m) => { m.opacity = base.opacity; m.transparent = base.transparent; });
    },
  });
}

const tag = (obj, ref) => { obj.userData.ref = ref; return obj; };
const countsFor = new WeakMap(); // one count per index: the index is rebuilt whenever the data changes

/** Map "room:<id>" | "floor:<id>" | "building:<id>" -> how many things beneath it need attention (each thing counted once). */
function attentionCounts(ix, now) {
  if (countsFor.has(ix)) return countsFor.get(ix);
  const a = attention(ix, now);
  const refs = new Map();
  for (const r of [...a.expired, ...a.soon, ...a.low, ...a.out, ...a.warnings.map((w) => w.ref)]) refs.set(`${r.kind}:${r.id}`, r);
  const counts = new Map();
  const bump = (k) => counts.set(k, (counts.get(k) ?? 0) + 1);
  for (const ref of refs.values()) {
    const above = ix.eqAnc.get(locate(ix, ref).equipmentId);
    if (!above) continue;
    bump(`room:${above.room}`);
    bump(`floor:${above.floor}`);
    bump(`building:${above.building}`);
  }
  countsFor.set(ix, counts);
  return counts;
}

/** "2 running · 1 done · ⚠ 3": run roll-ups plus how many things beneath need attention. */
const badge = (ix, ref, now) => {
  const r = rollup(ix, ref, now);
  const n = attentionCounts(ix, now).get(`${ref.kind}:${ref.id}`) ?? 0;
  return [r.running && `${r.running} running`, r.done && `${r.done} done`, n && `⚠ ${n}`].filter(Boolean).join(' · ');
};
/** A name + badge label; `k` enlarges it for zoomed-out levels where the camera is far away. */
const caption = (lines, x, y, z, k = 1) => {
  const l = labelSprite(lines);
  l.sprite.position.set(x, y, z);
  l.sprite.scale.multiplyScalar(k);
  return l.sprite;
};

/** Shared plumbing: build(ix, now) fills `group` and returns the camera target; update() rebuilds only when the data it draws changed. */
function level(stage, build, signatureOf) {
  const group = new THREE.Group();
  stage.root.add(group);
  let sig = null;
  const view = { group, target: null };
  view.update = (ix, now) => {
    const next = signatureOf(ix, now);
    if (next === sig) return;
    sig = next;
    for (const child of [...group.children]) disposeTree(child);
    view.target = build(ix, now, group, view);
    stage.markDirty();
  };
  view.dispose = () => disposeTree(group);
  return view;
}

export function showCampus(stage, ix, now) {
  const view = level(stage, (ix2, t, group) => {
    let x = 0;
    let maxD = 0;
    let maxH = 0;
    childrenOf(ix2, { kind: 'campus' }).forEach((b, i) => {
      const e = buildingExtent(ix2, b.id);
      const h = Math.max(1, e.levels) * STOREY;
      const block = tag(new THREE.Group(), { kind: 'building', id: b.id });
      block.add(place(box(e.w, h, e.d, PASTELS[i % PASTELS.length]), e.w / 2, h / 2, e.d / 2), caption([b.name || 'Building', badge(ix2, { kind: 'building', id: b.id }, t)], e.w / 2, h + 1.4, e.d / 2, 3));
      block.position.x = x;
      group.add(block);
      x += e.w + 3;
      maxD = Math.max(maxD, e.d);
      maxH = Math.max(maxH, h);
    });
    const w = Math.max(x - 3, DEFAULT.w);
    const ground = makeFloor(w + 4, Math.max(maxD, DEFAULT.d) + 4);
    ground.position.set(-2, -0.01, -2);
    group.add(ground);
    const d = Math.max(maxD, DEFAULT.d);
    return { ...groundTarget({ x: w / 2, y: maxH / 2, z: d / 2 }, stage.view().yaw), zoom: fitZoom(w, d, maxH, stage.aspect()) };
  }, (ix2, t) => childrenOf(ix2, { kind: 'campus' }).map((b) => `${b.id}:${b.name}:${JSON.stringify(buildingExtent(ix2, b.id))}:${badge(ix2, { kind: 'building', id: b.id }, t)}`).join('|'));
  view.update(ix, now);
  return view;
}

export function showBuilding(stage, ix, buildingId, now) {
  let gap = 0; // floors ease apart on entry
  const view = level(stage, (ix2, t, group) => {
    const floors = childrenOf(ix2, { kind: 'building', id: buildingId });
    const e = buildingExtent(ix2, buildingId);
    const holders = floors.map((f, i) => {
      const fg = tag(new THREE.Group(), { kind: 'floor', id: f.id });
      fg.add(place(box(e.w + 0.6, 0.2, e.d + 0.6, '#e8edf1'), e.w / 2, 0.1, e.d / 2));
      childrenOf(ix2, { kind: 'floor', id: f.id }).forEach((r, k) => {
        const rw = positive(r.w, DEFAULT.w);
        const rd = positive(r.d, DEFAULT.d);
        fg.add(place(box(rw, 0.5, rd, PASTELS[k % PASTELS.length]), (r.x || 0) + rw / 2, 0.45, (r.z || 0) + rd / 2));
      });
      fg.add(caption([f.name || `Level ${f.level}`, badge(ix2, { kind: 'floor', id: f.id }, t)], -0.4, 1.0, e.d + 0.5, 2));
      fg.userData.index = i;
      group.add(fg);
      return fg;
    });
    const stack = (g) => holders.forEach((fg, i) => { fg.position.y = i * (STOREY + g); });
    stack(gap);
    view.setGap = (g) => { gap = g; stack(g); stage.markDirty(); };
    const total = Math.max(1, floors.length) * (STOREY + GAP);
    return { ...groundTarget({ x: e.w / 2, y: total / 2, z: e.d / 2 }, stage.view().yaw), zoom: fitZoom(e.w, e.d, total, stage.aspect()) };
  }, (ix2, t) => childrenOf(ix2, { kind: 'building', id: buildingId }).map((f) => `${f.id}:${f.name}:${JSON.stringify(floorExtent(ix2, f.id))}:${childrenOf(ix2, { kind: 'floor', id: f.id }).map((r) => r.id + r.name).join(',')}:${badge(ix2, { kind: 'floor', id: f.id }, t)}`).join('|'));
  view.update(ix, now);
  stage.tweens.add({ duration: 700, from: 0, to: GAP, onUpdate: (g) => view.setGap?.(g) });
  return view;
}

export function showFloor(stage, ix, floorId, now) {
  const view = level(stage, (ix2, t, group) => {
    const e = floorExtent(ix2, floorId);
    const slab = box(e.w + 0.6, 0.12, e.d + 0.6, '#e8edf1');
    group.add(place(slab, e.w / 2, -0.06, e.d / 2));
    childrenOf(ix2, { kind: 'floor', id: floorId }).forEach((r, i) => {
      const rw = positive(r.w, DEFAULT.w);
      const rd = positive(r.d, DEFAULT.d);
      const wallH = 1.4;
      const room = tag(new THREE.Group(), { kind: 'room', id: r.id });
      const color = PASTELS[i % PASTELS.length];
      room.add(
        place(box(rw, 0.06, rd, color, { outline: false }), rw / 2, 0.03, rd / 2),
        place(box(rw, wallH, 0.12, '#dfe6ec'), rw / 2, wallH / 2, 0.06),
        place(box(rw, wallH, 0.12, '#dfe6ec'), rw / 2, wallH / 2, rd - 0.06),
        place(box(0.12, wallH, rd, '#dfe6ec'), 0.06, wallH / 2, rd / 2),
        place(box(0.12, wallH, rd, '#dfe6ec'), rw - 0.06, wallH / 2, rd / 2),
        caption([r.name || 'Room', badge(ix2, { kind: 'room', id: r.id }, t)], rw / 2, wallH + 0.8, rd / 2, 1.7),
      );
      room.position.set(r.x || 0, 0, r.z || 0);
      group.add(room);
    });
    return { cx: e.w / 2, cz: e.d / 2, zoom: fitZoom(e.w, e.d, 1.4, stage.aspect()) };
  }, (ix2, t) => childrenOf(ix2, { kind: 'floor', id: floorId }).map((r) => `${r.id}:${r.name}:${r.x},${r.z},${r.w},${r.d}:${badge(ix2, { kind: 'room', id: r.id }, t)}`).join('|'));
  view.update(ix, now);
  return view;
}
