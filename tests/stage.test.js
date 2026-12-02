import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { nextYaw, cameraPose, makeFloor, groundTarget, ELEVATION } from '../src/scene/stage.js';

test('groundTarget shifts the camera target so an elevated point sits mid-screen', () => {
  const flat = groundTarget({ x: 1, y: 0, z: 2 }, 45);
  assert.deepEqual([flat.cx, flat.cz], [1, 2]);
  const s = 1 / Math.tan((ELEVATION * Math.PI) / 180);
  const front = groundTarget({ x: 1, y: 1, z: 2 }, 0); // camera in front (+z): the far side is -z
  assert.ok(Math.abs(front.cx - 1) < 1e-9 && Math.abs(front.cz - (2 - s)) < 1e-9);
  const side = groundTarget({ x: 1, y: 1, z: 2 }, 90); // camera at +x: the far side is -x
  assert.ok(Math.abs(side.cx - (1 - s)) < 1e-9 && Math.abs(side.cz - 2) < 1e-9);
});

test('nextYaw snaps through 45, 135, 225, 315 and wraps both ways', () => {
  assert.equal(nextYaw(45, 1), 135);
  assert.equal(nextYaw(315, 1), 45);
  assert.equal(nextYaw(45, -1), 315);
  assert.equal(nextYaw(135, -1), 45);
  assert.equal(nextYaw(45 + 360, 1), 135); // unwrapped yaw is normalised first
  assert.equal(nextYaw(-45, 1), 45); // -45 is 315
});

test('cameraPose looks at the target from the front-right at yaw 45 and elevation ~35 degrees', () => {
  const { position, target } = cameraPose({ cx: 3, cz: 2, yaw: 45 }, 50);
  assert.deepEqual([target.x, target.y, target.z], [3, 0, 2]);
  const dx = position.x - 3;
  const dz = position.z - 2;
  assert.ok(dx > 0 && dz > 0);
  assert.ok(Math.abs(dx - dz) < 1e-9);
  const el = (Math.atan2(position.y, Math.hypot(dx, dz)) * 180) / Math.PI;
  assert.ok(Math.abs(el - ELEVATION) < 1e-6, `elevation ${el}`);
  assert.equal(ELEVATION, 35);
});

test('cameraPose at yaw 0 sits in front of the room (+z)', () => {
  const { position } = cameraPose({ cx: 0, cz: 0, yaw: 0 }, 10);
  assert.ok(Math.abs(position.x) < 1e-9 && position.z > 0);
});

test('makeFloor covers exactly w by d metres with its back-left corner at the origin', () => {
  const box = new THREE.Box3().setFromObject(makeFloor(6, 4));
  assert.ok(Math.abs(box.min.x) < 1e-9 && Math.abs(box.min.z) < 1e-9);
  assert.ok(Math.abs(box.max.x - 6) < 1e-9 && Math.abs(box.max.z - 4) < 1e-9);
});

test('makeFloor draws a grid line every 0.5 m', () => {
  const floor = makeFloor(6, 4);
  const lines = floor.children.find((c) => c.isLineSegments);
  // (6/0.5 + 1) vertical + (4/0.5 + 1) horizontal lines, two vertices each
  assert.equal(lines.geometry.attributes.position.count, (13 + 9) * 2);
});
