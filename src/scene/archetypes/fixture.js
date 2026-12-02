// Fixed furniture and fittings (sinks, eyewash, whiteboards, bins, carts, gas racks): a counter-like body with a dark
// basin and a tap, so it reads as "something fitted" rather than equipment. Nothing opens.
import * as THREE from 'three';
import { box, cylinder, place } from '../parts.js';

export default function fixture(spec) {
  const { w, d, h, color } = spec;
  const bodyH = h * 0.9;
  const group = new THREE.Group();
  group.add(
    place(box(w, bodyH, d, color), 0, bodyH / 2, 0),
    place(box(w * 0.6, 0.02, d * 0.5, '#6f7f8c', { outline: false }), 0, bodyH + 0.005, d * 0.05), // basin
    place(cylinder(0.018, 0.12, '#aebcc8', 12), 0, bodyH + 0.06, -d * 0.3), // tap
    place(box(0.03, 0.03, 0.14, '#aebcc8', { outline: false }), 0, bodyH + 0.11, -d * 0.22), // spout
  );
  return { group, setOpen: async () => {}, tick() {} };
}
