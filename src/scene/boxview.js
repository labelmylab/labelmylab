// A storage box in a drawer: a labelled blue box with a hinged lid. Selecting it lifts it out, scales it up and
// opens the lid to show a grid of tubes coloured by item. Tubes are built only when the lid first opens, as one
// instanced mesh, so closed containers cost nothing (the "5,000 items" rule).
import * as THREE from 'three';
import { box, place } from './parts.js';
import { labelSprite } from './labels.js';
import { assignSlots, parseGrid, slotToXY } from '../model/slots.js';
import { expiryStatus, parseHazards, stockStatus } from '../model/inventory.js';

export const BOX = { w: 0.13, h: 0.05, d: 0.13 };
const LID_OPEN = (-110 * Math.PI) / 180;
const LIFT = { y: 0.3, z: 0.45, scale: 3.2 }; // up, out toward the viewer, and bigger
const CAP_COLORS = { flammable: 0xf28c28, toxic: 0x8e44ad, acid: 0xe74c3c, base: 0x3498db, oxidizer: 0xf1c40f, corrosive: 0xc0392b, explosive: 0xc0392b, radioactive: 0x27ae60, biohazard: 0x16a085, cryogenic: 0x5dade2 };
const RED = 0xd64545;
const AMBER = 0xe0a21b;

const hueOf = (id) => {
  let h = 2166136261; // FNV-1a: neighbouring ids still get very different colours
  for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 360) / 360;
};

/** `baseY` is where the box rests (the tray surface, in its drawer's coordinates). */
export function buildBox(row, items, tweens, baseY = 0) {
  const group = new THREE.Group();
  group.userData.contentId = row.id;
  group.position.y = baseY;
  group.add(place(box(BOX.w, BOX.h, BOX.d, '#6fb7e9'), 0, BOX.h / 2, 0));

  const lid = place(new THREE.Group(), 0, BOX.h, -BOX.d / 2);
  lid.add(place(box(BOX.w, 0.012, BOX.d, '#4f9bd2'), 0, 0.006, BOX.d / 2));
  group.add(lid);

  const tag = labelSprite([row.label || 'Box']);
  tag.sprite.scale.multiplyScalar(0.3);
  tag.sprite.position.set(0, BOX.h + 0.09, 0);
  group.add(tag.sprite);

  // Tubes sit at their slot (items without one take the next free slot); a cap is tinted by the item's first hazard, and
  // a red or amber dot floats over anything out, expired, low or expiring. Built only when the lid first opens.
  let tubes = null;
  function ensureTubes() {
    if (tubes || !items.length) return;
    const slots = assignSlots(items, row.grid);
    const placed = items.filter((it) => slots.get(it.id));
    const { cols, rows } = parseGrid(row.grid);
    const pitch = (BOX.w - 0.02) / Math.max(cols, rows);
    const now = Date.now();
    const flagged = placed.map((it) => {
      const bad = stockStatus(it) === 'out' || expiryStatus(it, now) === 'expired';
      const warn = stockStatus(it) === 'low' || expiryStatus(it, now) === 'soon';
      return bad ? RED : warn ? AMBER : null;
    });
    tubes = new THREE.Group();
    const bodies = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.035, 10), new THREE.MeshToonMaterial({ color: 0xffffff }), placed.length);
    const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.007, 10), new THREE.MeshToonMaterial({ color: 0xffffff }), placed.length);
    const dotCount = flagged.filter(Boolean).length;
    const dots = dotCount ? new THREE.InstancedMesh(new THREE.SphereGeometry(0.0075, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), dotCount) : null;
    const m = new THREE.Matrix4();
    let d = 0;
    placed.forEach((it, i) => {
      const { col, row: r } = slotToXY(slots.get(it.id), row.grid);
      const x = -BOX.w / 2 + 0.01 + pitch * (0.5 + col);
      const z = -BOX.d / 2 + 0.01 + pitch * (0.5 + r);
      m.setPosition(x, BOX.h + 0.012, z);
      bodies.setMatrixAt(i, m);
      bodies.setColorAt(i, new THREE.Color().setHSL(hueOf(it.id), 0.55, 0.62));
      m.setPosition(x, BOX.h + 0.032, z);
      caps.setMatrixAt(i, m);
      const tag = parseHazards(it.hazard).tags.find((t) => CAP_COLORS[t]);
      caps.setColorAt(i, new THREE.Color(tag ? CAP_COLORS[tag] : 0xf2f4f6));
      if (flagged[i]) {
        m.setPosition(x, BOX.h + 0.055, z);
        dots.setMatrixAt(d, m);
        dots.setColorAt(d++, new THREE.Color(flagged[i]));
      }
    });
    tubes.add(bodies, caps, ...(dots ? [dots] : []));
    group.add(tubes);
  }

  let restZ = null; // where the box sits in its drawer, captured when it is first lifted
  return {
    id: row.id,
    group,
    /** Where the box ends up when lifted, in its drawer's coordinates (for aiming the camera). */
    liftedPosition() {
      restZ ??= group.position.z;
      return new THREE.Vector3(group.position.x, baseY + LIFT.y + (BOX.h * LIFT.scale) / 2, restZ + LIFT.z);
    },
    /** Lift out, scale up and open the lid (or put it back). */
    setSelected(on) {
      if (on) ensureTubes();
      restZ ??= group.position.z;
      const from = { y: group.position.y, z: group.position.z, s: group.scale.x, lid: lid.rotation.x };
      const to = { y: on ? baseY + LIFT.y : baseY, z: on ? restZ + LIFT.z : restZ, s: on ? LIFT.scale : 1, lid: on ? LID_OPEN : 0 };
      return tweens.add({
        duration: 550, from: 0, to: 1,
        onUpdate: (t) => {
          group.position.y = from.y + (to.y - from.y) * t;
          group.position.z = from.z + (to.z - from.z) * t;
          group.scale.setScalar(from.s + (to.s - from.s) * t);
          lid.rotation.x = from.lid + (to.lid - from.lid) * t;
        },
      });
    },
    dispose() {
      group.traverse((o) => {
        o.geometry?.dispose();
        for (const mat of Array.isArray(o.material) ? o.material : [o.material]) { mat?.map?.dispose(); mat?.dispose(); }
      });
      group.removeFromParent();
    },
  };
}
