// The fallback: a plain box with a darker band on its front (+z). Used for Custom and for unknown kinds. While running
// it shows the generic signs: a glowing top that pulses, a ring that turns, and a light hum.
import * as THREE from 'three';
import { box, place, wave } from '../parts.js';

export default function custom(spec) {
  const { w, d, h, color } = spec;
  const group = new THREE.Group();
  group.add(place(box(w, h, d, color), 0, h / 2, 0));
  const band = new THREE.Color(color).multiplyScalar(0.72);
  group.add(place(box(w * 0.9, h * 0.22, 0.012, band, { outline: false }), 0, h * 0.78, d / 2 + 0.006));

  const glow = place(box(w * 0.7, 0.01, d * 0.7, '#ffd27a', { outline: false }), 0, h + 0.006, 0);
  glow.visible = false;
  const ring = place(new THREE.Mesh(new THREE.TorusGeometry(Math.min(w, d) * 0.3, 0.012, 8, 32), new THREE.MeshBasicMaterial({ color: 0x1f8a8a })), 0, h + 0.03, 0);
  ring.rotation.x = Math.PI / 2;
  ring.visible = false;
  group.add(glow, ring);

  return {
    group,
    setOpen: async () => {},
    tick(now, state, progress, reduced) {
      const on = state === 'running';
      glow.visible = ring.visible = on;
      const moving = on && !reduced;
      const pulse = moving ? wave(now, 0.9, 0.1) : 0;
      glow.scale.set(1 + pulse, 1, 1 + pulse);
      ring.rotation.z = moving ? now * 0.003 : 0;
      group.position.x = moving ? wave(now, 7.7, 0.002) : 0;
    },
  };
}
