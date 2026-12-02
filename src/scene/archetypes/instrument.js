// Analytical instruments (microscopes, sequencers, plate readers, HPLC, imagers...): a body with a screen and a status
// light. Where the real machine has one, a sample tray slides out (detail 'tray') or an access door swings open
// (detail 'door'). While running the screen shows a progress bar, the status light pulses, and `detail` picks the
// extra motion that machine is known for: a scanning line, a chromatogram, a spectrum, a laser and droplets, a moving
// stage, a pipetting arm, or an imager flash.
import * as THREE from 'three';
import { box, place, wave } from '../parts.js';

const DOOR_OPEN = (-100 * Math.PI) / 180;

export default function instrument(spec, tweens) {
  const { w, d, h, color, detail } = spec;
  const lowerH = h * 0.55;
  const topY = lowerH + h * 0.4; // top of the upper housing
  const frontZ = d * 0.355 + 0.01; // the screen's z
  const group = new THREE.Group();
  group.add(
    place(box(w, lowerH, d, color), 0, lowerH / 2, 0),
    place(box(w * 0.9, h * 0.4, d * 0.85, color), 0, lowerH + (h * 0.4) / 2, -d * 0.07),
    place(box(w * 0.4, h * 0.16, 0.02, '#26323b', { outline: false }), 0, lowerH + h * 0.2, frontZ), // screen
  );
  const led = place(box(0.035, 0.035, 0.012, '#4ad66d', { outline: false }), w * 0.38, lowerH + h * 0.33, frontZ);
  group.add(led);
  group.userData.led = led;

  // progress bar on the screen: scaled from its left edge
  const barPivot = place(new THREE.Group(), -w * 0.17, lowerH + h * 0.13, frontZ + 0.012);
  barPivot.add(place(box(w * 0.34, 0.012, 0.004, '#4ad66d', { outline: false }), w * 0.17, 0, 0));
  barPivot.visible = false;
  group.add(barPivot);

  const mesh = (geo, color2, opacity = 1) => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color2, transparent: opacity < 1, opacity }));
  const bars = (n, x0, span, y, z, bw, bh) => Array.from({ length: n }, (_, i) => {
    const bar = place(mesh(new THREE.BoxGeometry(bw, bh, 0.004), 0x4ad66d), x0 + (i + 0.5) * (span / n), y, z);
    bar.visible = false;
    group.add(bar);
    return bar;
  });

  // the extra, per-kind motion: each returns { tick(now, on, reduced), rest() }
  const extras = {
    scan() {
      const line = place(mesh(new THREE.BoxGeometry(w * 0.7, 0.008, 0.012), 0x4aa3ff), 0, topY + 0.008, -d * 0.07);
      group.add(line);
      return { tick: (now, on, reduced) => { line.visible = on; line.position.z = -d * 0.07 + (on && !reduced ? wave(now, 1.3, d * 0.28) : 0); }, rest: () => { line.visible = false; line.position.z = -d * 0.07; } };
    },
    trace() {
      const b = bars(8, -w * 0.18, w * 0.36, lowerH + h * 0.2, frontZ + 0.012, w * 0.03, h * 0.12);
      return { tick: (now, on, reduced) => b.forEach((bar, i) => { bar.visible = on; bar.scale.y = 0.4 + (on && !reduced ? 0.6 * Math.abs(wave(now - i * 90, 1.7)) : 0); }), rest: () => b.forEach((bar) => { bar.visible = false; bar.scale.y = 1; }) };
    },
    spectrum() {
      const b = bars(10, -w * 0.18, w * 0.36, lowerH + h * 0.2, frontZ + 0.012, w * 0.025, h * 0.12);
      return { tick: (now, on, reduced) => b.forEach((bar, i) => { bar.visible = on; bar.scale.y = 0.3 + (on && !reduced ? 0.7 * Math.abs(wave(now, 0.9 + i * 0.37, 1, i)) : 0); }), rest: () => b.forEach((bar) => { bar.visible = false; bar.scale.y = 1; }) };
    },
    laser() {
      const beam = place(mesh(new THREE.BoxGeometry(0.01, 0.01, d * 0.4), 0xff4455), 0, lowerH * 0.6, d / 2 + d * 0.2);
      beam.visible = false;
      const drops = [0, 1, 2, 3].map((i) => { const s = place(mesh(new THREE.SphereGeometry(0.012, 8, 6), 0x8fd0ff), 0, lowerH * 0.5, d / 2 + 0.05); s.visible = false; group.add(s); return s; });
      group.add(beam);
      return {
        tick(now, on, reduced) {
          beam.visible = on;
          beam.scale.z = 1 + (on && !reduced ? wave(now, 13, 0.3) : 0);
          drops.forEach((s, i) => { s.visible = on; s.position.y = lowerH * 0.5 - (on && !reduced ? ((now * 0.0011 + i / 4) % 1) * lowerH * 0.4 : 0); });
        },
        rest() { beam.visible = false; beam.scale.z = 1; drops.forEach((s) => { s.visible = false; s.position.y = lowerH * 0.5; }); },
      };
    },
    stage() {
      const plate = place(box(w * 0.4, 0.015, d * 0.3, '#dde4ea', { outline: false }), 0, topY + 0.008, d * 0.05);
      const turret = place(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 12), 0x8896a3), w * 0.25, topY + 0.03, -d * 0.1);
      group.add(plate, turret);
      return { tick: (now, on, reduced) => { const moving = on && !reduced; plate.position.x = moving ? wave(now, 0.7, w * 0.12) : 0; turret.rotation.y = moving ? now * 0.002 : 0; }, rest: () => { plate.position.x = 0; turret.rotation.y = 0; } };
    },
    arm() {
      const rail = place(mesh(new THREE.BoxGeometry(w * 0.8, 0.015, 0.015), 0x8896a3), 0, topY + 0.05, d * 0.1);
      const head = place(mesh(new THREE.BoxGeometry(0.03, 0.08, 0.03), 0x4aa3ff), 0, topY + 0.01, d * 0.1);
      group.add(rail, head);
      return { tick: (now, on, reduced) => { const moving = on && !reduced; head.position.x = moving ? wave(now, 0.6, w * 0.3) : 0; head.position.z = d * 0.1 + (moving ? wave(now, 1.1, d * 0.12) : 0); }, rest: () => { head.position.x = 0; head.position.z = d * 0.1; } };
    },
    flash() {
      const panel = place(mesh(new THREE.BoxGeometry(w * 0.8, 0.008, d * 0.6), 0xffffff, 0.7), 0, topY + 0.006, -d * 0.07);
      panel.visible = false;
      group.add(panel);
      return { tick: (now, on, reduced) => { panel.visible = on; panel.scale.y = 1 + (on && !reduced ? 2 * Math.abs(wave(now, 1.9)) : 0); }, rest: () => { panel.visible = false; panel.scale.y = 1; } };
    },
  };
  extras.tray = extras.scan; // a plate reader scans while its tray is in
  const extra = extras[detail]?.();

  let setOpen = async () => {};
  if (detail === 'tray') {
    const tray = new THREE.Group();
    tray.add(place(box(w * 0.5, 0.03, d * 0.5, '#dde4ea'), 0, 0, 0), place(box(w * 0.5, lowerH * 0.35, 0.02, '#aebcc8'), 0, lowerH * 0.1, d * 0.25 + 0.01));
    tray.position.set(0, lowerH * 0.35, d * 0.2);
    group.add(tray);
    setOpen = (open) => tweens.add({ duration: 550, from: tray.position.z, to: d * 0.2 + (open ? d * 0.55 : 0), onUpdate: (v) => { tray.position.z = v; } });
  } else if (detail === 'door') {
    const pivot = place(new THREE.Group(), -w * 0.3, 0, d / 2);
    pivot.add(place(box(w * 0.6, lowerH * 0.7, 0.02, '#aebcc8'), w * 0.3, lowerH * 0.4, 0.01));
    group.add(pivot);
    setOpen = (open) => tweens.add({ duration: 550, from: pivot.rotation.y, to: open ? DOOR_OPEN : 0, onUpdate: (v) => { pivot.rotation.y = v; } });
  }

  return {
    group,
    setOpen,
    tick(now, state, progress, reduced) {
      const on = state === 'running';
      barPivot.visible = on;
      barPivot.scale.x = on ? Math.max(0.02, progress ?? 0.5) : 1;
      led.scale.setScalar(1 + (on && !reduced ? wave(now, 2.6, 0.5) : 0));
      if (on) extra?.tick(now, true, reduced);
      else extra?.rest();
    },
  };
}
