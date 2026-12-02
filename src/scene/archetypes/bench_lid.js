// Benchtop unit with a hinged top lid (centrifuges, thermocyclers, shakers, sonicators).
import * as THREE from 'three';
import { box, cylinder, place, wave } from '../parts.js';

const LID_OPEN = (-100 * Math.PI) / 180;

export default function benchLid(spec, tweens) {
  const { w, d, h, color } = spec;
  const bodyH = h * 0.85;
  const group = new THREE.Group();
  group.add(
    place(box(w, bodyH, d, color), 0, bodyH / 2, 0),
    place(box(w * 0.4, h * 0.14, 0.012, '#26323b', { outline: false }), 0, bodyH * 0.55, d / 2 + 0.006), // front display
  );
  const rotor = place(cylinder(Math.min(w, d) * 0.3, 0.04, '#aebcc8'), 0, bodyH + 0.02, 0);
  group.add(rotor);
  group.userData.rotor = rotor;

  const lid = place(new THREE.Group(), 0, bodyH, -d / 2); // hinged along the back edge
  lid.add(place(box(w, h * 0.15, d, color), 0, h * 0.075, d / 2));
  group.add(lid);
  const led = place(box(0.04, 0.03, 0.012, '#4ad66d', { outline: false }), w * 0.35, bodyH * 0.8, d / 2 + 0.006);
  group.add(led);

  // Running: the rotor spins up, holds, and spins down as the run ends (speed follows progress); the body hums.
  let angle = 0;
  let last = null;
  const rest = () => { angle = 0; last = null; rotor.rotation.y = 0; group.position.x = 0; led.scale.x = 1; };

  return {
    group,
    setOpen: (open) => tweens.add({ duration: 600, from: lid.rotation.x, to: open ? LID_OPEN : 0, onUpdate: (v) => { lid.rotation.x = v; } }),
    tick(now, state, progress, reduced) {
      if (state !== 'running' || reduced) { rest(); return; }
      const p = progress ?? 0.5;
      const speed = p < 0.1 ? p / 0.1 : p > 0.9 ? (1 - p) / 0.1 : 1;
      const dt = last == null ? 0 : Math.min(now - last, 100);
      last = now;
      angle += speed * dt * 0.02;
      rotor.rotation.y = angle;
      group.position.x = wave(now, 11.3, 0.002 * speed);
      led.scale.x = 1 + wave(now, 2.6, 0.5);
    },
  };
}
