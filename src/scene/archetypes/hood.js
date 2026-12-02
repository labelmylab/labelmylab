// Fume hood / biosafety cabinet / laminar flow: an open-fronted cabinet with a glass sash that slides up.
import * as THREE from 'three';
import { box, place, shell } from '../parts.js';

export default function hood(spec, tweens) {
  const { w, d, h, color } = spec;
  const t = 0.05;
  const group = new THREE.Group();
  group.add(shell(w, h, d, t, color));
  group.add(place(box(w - 2 * t, 0.03, d - 2 * t - 0.05, '#c9d3db'), 0, h * 0.3, -0.02)); // work surface
  const light = place(box(w * 0.7, 0.03, 0.06, '#fffdf0', { outline: false }), 0, h - t - 0.03, d / 2 - 0.1);
  group.add(light);
  group.userData.light = light;

  const sash = place(box(w - 2 * t - 0.02, h * 0.45, 0.02, '#bfe3f2'), 0, h * 0.35, d / 2 - 0.02);
  sash.material.transparent = true;
  sash.material.opacity = 0.4;
  group.add(sash);
  const lift = h * 0.4;
  const closedY = sash.position.y;

  // Running: the light is on and air drifts down the open face.
  const flow = [0, 1, 2, 3, 4].map((i) => {
    const streak = place(new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.09, 0.015), new THREE.MeshBasicMaterial({ color: 0x9fd8ee, transparent: true, opacity: 0.7 })), -w * 0.35 + i * w * 0.175, h * 0.9, d / 2 - 0.12);
    streak.visible = false;
    group.add(streak);
    return streak;
  });

  return {
    group,
    setOpen: (open) => tweens.add({ duration: 600, from: sash.position.y, to: closedY + (open ? lift : 0), onUpdate: (v) => { sash.position.y = v; } }),
    tick(now, state, progress, reduced) {
      const on = state === 'running';
      light.material.emissive.setHex(on ? 0xffffe0 : 0x000000);
      flow.forEach((streak, i) => {
        streak.visible = on;
        streak.position.y = h * 0.9 - (on && !reduced ? ((now * 0.0006 + i / 5) % 1) * h * 0.6 : 0);
      });
    },
  };
}
