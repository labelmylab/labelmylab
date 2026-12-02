// Shared building blocks for the procedural equipment models: toon-shaded boxes with soft outlines.
// Conventions: a model's origin is the centre of its footprint on the floor; its front faces +z.
import * as THREE from 'three';

export const OUTLINE = 0x56606b;
export const OUTLINE_HOVER = 0x1f8a8a;

export function box(w, h, d, color, { outline = true } = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshToonMaterial({ color }));
  if (outline) {
    const lines = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry),
      new THREE.LineBasicMaterial({ color: OUTLINE, transparent: true, opacity: 0.55 }),
    );
    lines.userData.isOutline = true;
    mesh.add(lines);
  }
  return mesh;
}

export function cylinder(radius, height, color, segments = 28) {
  return new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), new THREE.MeshToonMaterial({ color }));
}

export function place(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

/** An open-fronted shell (bottom, top, back, left, right panels of thickness t). Open side faces +z. */
export function shell(w, h, d, t, color) {
  const g = new THREE.Group();
  g.add(
    place(box(w, t, d, color), 0, t / 2, 0),
    place(box(w, t, d, color), 0, h - t / 2, 0),
    place(box(w, h, t, color), 0, h / 2, -d / 2 + t / 2),
    place(box(t, h, d, color), -w / 2 + t / 2, h / 2, 0),
    place(box(t, h, d, color), w / 2 - t / 2, h / 2, 0),
  );
  return g;
}

/** A sine wave of the clock: frequency in hertz, amplitude amp, centred on zero. */
export const wave = (nowMs, hz, amp = 1, phase = 0) => Math.sin(nowMs * 0.001 * 2 * Math.PI * hz + phase) * amp;

/** Recolour every outline under root (hex), or restore the normal soft outline (null). */
export function tintOutline(root, hex) {
  root.traverse((o) => {
    if (!o.userData.isOutline) return;
    o.material.color.setHex(hex ?? OUTLINE);
    o.material.opacity = hex == null ? 0.55 : 1;
  });
}

export const setOutline = (root, on) => tintOutline(root, on ? OUTLINE_HOVER : null);

export function disposeTree(root) {
  root?.traverse((o) => {
    o.geometry?.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      m?.map?.dispose();
      m?.dispose();
    }
  });
  root?.removeFromParent();
}
