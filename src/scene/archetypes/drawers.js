// A stack of n drawers inside a cabinet (upright freezers, storage cabinets). Each drawer is a tray with a coloured
// front; focus(slot) slides one out so the room view can show the boxes inside it.
import * as THREE from 'three';
import { box, place } from '../parts.js';

const ACCENT = '#5aa9e6';

/** Adds the drawers to `parent`. n = 0 gives an inert result (no slots, nothing to slide). */
export function stackedDrawers({ n, w, d, h, t, tweens, parent }) {
  const innerW = w - 2 * t - 0.04;
  const innerD = d - 2 * t - 0.06;
  const zone = h - 2 * t - 0.2;
  const dh = n > 0 ? zone / n - 0.03 : 0;
  const drawers = [];
  for (let i = 0; i < n; i++) {
    const drawer = new THREE.Group();
    drawer.add(box(innerW, dh, innerD, '#dde4ea'), place(box(innerW, dh, 0.03, ACCENT), 0, 0, innerD / 2 + 0.015));
    drawer.position.set(0, t + 0.1 + i * (zone / n) + dh / 2, -0.02);
    drawer.userData.slotIndex = i;
    drawers.push(drawer);
    parent.add(drawer);
  }

  let out = null;
  const slide = (drawer, to) =>
    tweens.add({ duration: 450, from: drawer.position.z, to, onUpdate: (v) => { drawer.position.z = v; } });

  return {
    slotGroup: (i) => drawers[i] ?? null,
    slotInfo: n > 0 ? { innerW, innerD, trayTop: dh / 2 } : null,
    /** Slide the nth drawer out (null slides the open one back in). */
    async focus(slot) {
      const jobs = [];
      if (out !== null && out !== slot && drawers[out]) jobs.push(slide(drawers[out], -0.02));
      out = drawers[slot] ? slot : null;
      if (out !== null) jobs.push(slide(drawers[out], -0.02 + innerD * 0.8));
      await Promise.all(jobs);
    },
  };
}
