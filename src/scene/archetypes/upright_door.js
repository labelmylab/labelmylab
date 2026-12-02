// Cabinet with a hinged front door; when it holds contents, a rack of drawers slides out (focus).
import * as THREE from 'three';
import { box, place, shell, wave } from '../parts.js';
import { stackedDrawers } from './drawers.js';

const DOOR_OPEN = (-100 * Math.PI) / 180;

export default function uprightDoor(spec, tweens) {
  const { w, d, h, color } = spec;
  const t = 0.04;
  const group = new THREE.Group();
  group.add(shell(w, h, d, t, color));
  const rack = stackedDrawers({ n: spec.holds ? spec.slots : 0, w, d, h, t, tweens, parent: group });

  const pivot = place(new THREE.Group(), -w / 2, 0, d / 2);
  pivot.add(
    place(box(w - 0.02, h - 0.06, 0.05, color), (w - 0.02) / 2, h / 2, 0.025),
    place(box(0.03, h * 0.35, 0.04, '#9aa6b1'), w - 0.09, h / 2, 0.065),
  );
  group.add(pivot);

  // Incubators and ovens (not storage) glow in the window and pulse their display while a run is on.
  const glow = spec.holds ? null : place(box(w * 0.5, h * 0.3, 0.006, '#ffb066', { outline: false }), (w - 0.02) / 2, h * 0.62, 0.052);
  const display = spec.holds ? null : place(box(0.12, 0.04, 0.006, '#4aa3ff', { outline: false }), (w - 0.02) / 2, h * 0.9, 0.054);
  if (glow) {
    glow.material.transparent = true;
    glow.material.opacity = 0.55;
    glow.visible = false;
    pivot.add(glow, display);
  }

  return {
    group,
    slotGroup: rack.slotGroup,
    slotInfo: rack.slotInfo,
    focus: rack.focus,
    setOpen: (open) =>
      tweens.add({ duration: 700, from: pivot.rotation.y, to: open ? DOOR_OPEN : 0, onUpdate: (v) => { pivot.rotation.y = v; } }),
    tick(now, state, progress, reduced) {
      if (!glow) return; // storage never runs
      const on = state === 'running';
      glow.visible = on;
      const pulse = on && !reduced ? wave(now, 0.9, 0.08) : 0;
      glow.scale.set(1 + pulse, 1 + pulse, 1);
      display.scale.x = 1 + (on && !reduced ? wave(now, 2.3, 0.3) : 0);
    },
  };
}
