// Run-status furniture around a machine: a ring on the floor that shows the time left (green and pulsing when done) and
// a floating avatar for whoever started the run. initials() and avatarColor() are pure; the avatar needs a canvas.
import * as THREE from 'three';

export function initials(user) {
  const local = String(user ?? '').split('@')[0].trim();
  const parts = local.split(/[\s._-]+/).filter(Boolean);
  return parts.length ? parts.slice(0, 2).map((p) => p[0].toUpperCase()).join('') : '?';
}

/** The same person always gets the same colour. */
export function avatarColor(user) {
  let h = 2166136261;
  for (const ch of String(user ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return `hsl(${(h >>> 0) % 360} 55% 52%)`;
}

/** A small coloured circle with the person's initials, floating above the machine. */
export function makeAvatar(user) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  g.fillStyle = avatarColor(user);
  g.beginPath(); g.arc(64, 64, 54, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff';
  g.font = '600 52px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(initials(user), 64, 68);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(0.34, 0.34, 1);
  sprite.renderOrder = 11;
  sprite.userData.user = user;
  return sprite;
}

const TAU = Math.PI * 2;

/** A flat ring around the machine's footprint: the arc is the time left while running; solid green pulse when done. */
export function makeStatusRing(radius = 0.6) {
  const object = new THREE.Group();
  object.visible = false;
  const material = new THREE.MeshBasicMaterial({ color: 0x1f8a8a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
  let arcNow = TAU;
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 0.06, 64, 1, 0, TAU), material);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  object.add(ring);

  const setArc = (arc) => {
    if (Math.abs(arc - arcNow) < 0.02) return;
    ring.geometry.dispose();
    ring.geometry = new THREE.RingGeometry(radius, radius + 0.06, 64, 1, 0, arc);
    arcNow = arc;
  };

  return {
    object,
    arc: () => arcNow,
    color: () => material.color.getHex(),
    /** progress is 0..1 or null (no end time known); nowMs drives the pulse (none under reduced motion). */
    update(state, progress, reduced, nowMs = 0) {
      object.visible = state !== 'idle';
      if (!object.visible) return;
      const done = state === 'done';
      material.color.setHex(done ? 0x2e9d5b : 0x1f8a8a);
      setArc(done || progress == null ? TAU : Math.max(0.12, TAU * (1 - progress)));
      const pulse = reduced ? 0 : Math.sin(nowMs * 0.006) * (done ? 0.08 : progress == null ? 0.04 : 0);
      object.scale.setScalar(1 + pulse);
    },
    dispose() {
      ring.geometry.dispose();
      material.dispose();
    },
  };
}
