// Small box with a hinged front door and a control panel (microwave, autoclave, hot-air oven, ...).
import * as THREE from 'three';
import { box, cylinder, place, shell, wave } from '../parts.js';

const DOOR_OPEN = (-110 * Math.PI) / 180;

export default function benchDoor(spec, tweens) {
  const { w, d, h, color } = spec;
  const t = 0.03;
  const doorW = w * 0.72;
  const group = new THREE.Group();

  const cavity = shell(doorW, h, d, t, color);
  cavity.position.x = -w / 2 + doorW / 2;
  group.add(cavity);
  const turntable = place(cylinder(doorW * 0.38, 0.01, '#9fb4c4'), -w / 2 + doorW / 2, t + 0.02, 0);
  group.add(turntable);

  const panel = box(w - doorW, h, d, '#3b4550');
  panel.position.set(w / 2 - (w - doorW) / 2, h / 2, 0);
  group.add(panel);
  for (let i = 0; i < 3; i++) group.add(place(box(0.03, 0.025, 0.01, '#d7dde3', { outline: false }), w / 2 - (w - doorW) / 2, h * (0.7 - i * 0.22), d / 2 + 0.005));

  const pivot = place(new THREE.Group(), -w / 2, 0, d / 2);
  pivot.add(
    place(box(doorW, h - 0.02, 0.03, color), doorW / 2, h / 2, 0.015),
    place(box(doorW - 0.08, h - 0.1, 0.004, '#26323b', { outline: false }), doorW / 2, h / 2, 0.032),
  );
  group.add(pivot);
  group.userData.turntable = turntable;
  const light = place(box(doorW * 0.5, 0.012, d * 0.3, '#fff3c4', { outline: false }), -w / 2 + doorW / 2, h - t - 0.01, 0);
  light.visible = false;
  group.add(light);

  return {
    group,
    setOpen: (open) =>
      tweens.add({ duration: 600, from: pivot.rotation.y, to: open ? DOOR_OPEN : 0, onUpdate: (v) => { pivot.rotation.y = v; } }),
    /** Running: the light is on, the turntable turns and the body hums. Reduced motion keeps only the light. */
    tick(now, state, progress, reduced) {
      const on = state === 'running';
      light.visible = on;
      const moving = on && !reduced;
      turntable.rotation.y = moving ? now * 0.0021 : 0;
      group.position.x = moving ? wave(now, 8.3, 0.003) : 0;
    },
  };
}
