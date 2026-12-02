// Low chest with a top lid (chest freezers, LN2 dewars, dry-ice boxes, ice machines, water baths).
// When it holds contents, baskets stand side by side inside; focus(slot) lifts one up above the rim.
import * as THREE from 'three';
import { box, place } from '../parts.js';

const LID_OPEN = (-105 * Math.PI) / 180;

export default function chestLid(spec, tweens) {
  const { w, d, h, color } = spec;
  const t = 0.05;
  const wall = h * 0.88;
  const group = new THREE.Group();
  group.add(
    place(box(w, t, d, color), 0, t / 2, 0),
    place(box(w, wall, t, color), 0, wall / 2, -d / 2 + t / 2),
    place(box(w, wall, t, color), 0, wall / 2, d / 2 - t / 2),
    place(box(t, wall, d, color), -w / 2 + t / 2, wall / 2, 0),
    place(box(t, wall, d, color), w / 2 - t / 2, wall / 2, 0),
  );

  const lid = place(new THREE.Group(), 0, wall, -d / 2); // hinged along the back edge
  lid.add(place(box(w, h * 0.12, d, color), 0, h * 0.06, d / 2), place(box(0.18, 0.03, 0.04, '#9aa6b1'), 0, h * 0.13, d - 0.05));
  group.add(lid);

  const n = spec.holds ? spec.slots : 0;
  const span = w - 2 * t - 0.04;
  const basketW = n > 0 ? span / n - 0.03 : 0;
  const innerD = d - 2 * t - 0.06;
  const bh = 0.08;
  const restY = wall * 0.55;
  const liftedY = wall + 0.3;
  const baskets = [];
  for (let i = 0; i < n; i++) {
    const basket = new THREE.Group();
    basket.add(box(basketW, bh, innerD, '#dde4ea'), place(box(basketW, bh, 0.03, '#5aa9e6'), 0, 0, innerD / 2 + 0.015));
    basket.position.set(-span / 2 + (i + 0.5) * (span / n), restY, 0);
    basket.userData.slotIndex = i;
    baskets.push(basket);
    group.add(basket);
  }
  // Water baths and ice machines (not storage) steam while a run is on: three puffs rise from the lid and fade.
  const puffs = spec.holds ? [] : [0, 1, 2].map((i) => {
    const puff = place(new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })), (i - 1) * w * 0.25, h, 0);
    puff.visible = false;
    group.add(puff);
    return puff;
  });
  let up = null;
  const lift = (basket, to) => tweens.add({ duration: 450, from: basket.position.y, to, onUpdate: (v) => { basket.position.y = v; } });

  return {
    group,
    slotGroup: (i) => baskets[i] ?? null,
    slotInfo: n > 0 ? { innerW: basketW, innerD, trayTop: bh / 2 } : null,
    setOpen: (open) => tweens.add({ duration: 700, from: lid.rotation.x, to: open ? LID_OPEN : 0, onUpdate: (v) => { lid.rotation.x = v; } }),
    async focus(slot) {
      const jobs = [];
      if (up !== null && up !== slot && baskets[up]) jobs.push(lift(baskets[up], restY));
      up = baskets[slot] ? slot : null;
      if (up !== null) jobs.push(lift(baskets[up], liftedY));
      await Promise.all(jobs);
    },
    tick(now, state, progress, reduced) {
      const on = state === 'running';
      puffs.forEach((puff, i) => {
        puff.visible = on;
        if (!on || reduced) { puff.position.y = h; puff.scale.setScalar(1); puff.material.opacity = 0.5; return; } // at rest
        const u = (now * 0.0004 + i / 3) % 1;
        puff.position.y = h + u * 0.5;
        puff.scale.setScalar(0.6 + u * 0.9);
        puff.material.opacity = 0.5 * (1 - u);
      });
    },
  };
}
