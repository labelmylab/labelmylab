// Cabinet with two doors that swing open (chemical, flammables and acid cabinets, drawer cabinets, shelving).
import * as THREE from 'three';
import { box, place, shell } from '../parts.js';
import { stackedDrawers } from './drawers.js';

const OPEN = (100 * Math.PI) / 180;

export default function storageCabinet(spec, tweens) {
  const { w, d, h, color } = spec;
  const t = 0.04;
  const group = new THREE.Group();
  group.add(shell(w, h, d, t, color));
  const rack = stackedDrawers({ n: spec.holds ? spec.slots : 0, w, d, h, t, tweens, parent: group });

  const doorW = w / 2 - 0.01;
  const door = (side) => {
    const pivot = place(new THREE.Group(), side * (w / 2), 0, d / 2);
    pivot.add(
      place(box(doorW, h - 0.06, 0.04, color), -side * (doorW / 2), h / 2, 0.02),
      place(box(0.025, h * 0.25, 0.03, '#9aa6b1'), -side * (doorW - 0.05), h / 2, 0.055),
    );
    group.add(pivot);
    return pivot;
  };
  const left = door(-1);
  const right = door(1);
  const swing = (pivot, to) => tweens.add({ duration: 650, from: pivot.rotation.y, to, onUpdate: (v) => { pivot.rotation.y = v; } });

  return {
    group,
    slotGroup: rack.slotGroup,
    slotInfo: rack.slotInfo,
    focus: rack.focus,
    setOpen: (open) => Promise.all([swing(left, open ? -OPEN : 0), swing(right, open ? OPEN : 0)]).then(() => undefined),
    tick() {},
  };
}
