// A slab on legs: benches, desks, island benches. Nothing opens.
import * as THREE from 'three';
import { box, place } from '../parts.js';

export default function surface(spec) {
  const { w, d, h, color } = spec;
  const group = new THREE.Group();
  group.add(place(box(w, 0.05, d, color), 0, h - 0.025, 0));
  const lx = w / 2 - 0.05;
  const lz = d / 2 - 0.05;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    group.add(place(box(0.05, h - 0.05, 0.05, '#c3ccd4'), sx * lx, (h - 0.05) / 2, sz * lz));
  }
  return { group, setOpen: async () => {}, tick() {} };
}
