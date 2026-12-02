import test from 'node:test';
import assert from 'node:assert/strict';
import { snap, footprint, clampToRoom, overlaps, isValidPlacement, newEquipment, moveToRoom, rotateEquipment } from '../src/model/layout.js';

test('rotateEquipment turns a quarter and pulls the footprint back inside the room', () => {
  const room = { id: 'r1', w: 6, d: 4 };
  // a bench (1.2 x 0.6) against the back wall turns into 0.6 x 1.2 and stays inside
  const bench = { id: 'b', kind: 'bench', x: 0.6, z: 0.3, rot: 0 };
  const turned = rotateEquipment(bench, room, 'a@b', '2026-12-02T10:00:00.000Z');
  assert.deepEqual([turned.rot, turned.x, turned.z], [90, 0.6, 0.6]); // x already clears the wall, z moves out to 0.6
  assert.deepEqual([turned.updated_by, turned.updated_at], ['a@b', '2026-12-02T10:00:00.000Z']);
  assert.equal(rotateEquipment({ ...bench, rot: 270 }, room, 'a@b').rot, 0);
});

const NOW = '2026-12-02T10:00:00.000Z';

test('snap rounds to the 5 cm grid without float noise', () => {
  assert.equal(snap(0.07), 0.05);
  assert.equal(snap(0.08), 0.1);
  assert.equal(snap(0.15), 0.15);
  assert.equal(snap(1.234), 1.25);
  assert.equal(snap(-0.02), 0);
  assert.equal(snap(1.1, 0.25), 1);
});

test('footprint swaps width and depth for quarter turns', () => {
  assert.deepEqual(footprint(0.5, 1, 0), { w: 0.5, d: 1 });
  assert.deepEqual(footprint(0.5, 1, 90), { w: 1, d: 0.5 });
  assert.deepEqual(footprint(0.5, 1, 180), { w: 0.5, d: 1 });
  assert.deepEqual(footprint(0.5, 1, 270), { w: 1, d: 0.5 });
  assert.deepEqual(footprint(0.5, 1, -90), { w: 1, d: 0.5 });
});

test('clampToRoom keeps the whole footprint inside the room', () => {
  const room = { w: 6, d: 4 };
  assert.deepEqual(clampToRoom({ x: -1, z: 9 }, { w: 1, d: 1 }, 0, room), { x: 0.5, z: 3.5 });
  assert.deepEqual(clampToRoom({ x: 3, z: 2 }, { w: 1, d: 1 }, 0, room), { x: 3, z: 2 });
  // turned a quarter, a 2 x 1 item occupies 1 x 2
  assert.deepEqual(clampToRoom({ x: 0, z: 9 }, { w: 2, d: 1 }, 90, room), { x: 0.5, z: 3 });
  // bigger than the room: centred
  assert.deepEqual(clampToRoom({ x: 0, z: 0 }, { w: 9, d: 9 }, 0, room), { x: 3, z: 2 });
});

test('overlaps is true for real overlap and false for touching edges', () => {
  const a = { x: 1, z: 1, w: 1, d: 1, rot: 0 };
  assert.equal(overlaps(a, { x: 1.5, z: 1, w: 1, d: 1, rot: 0 }), true);
  assert.equal(overlaps(a, { x: 2, z: 1, w: 1, d: 1, rot: 0 }), false); // touching
  assert.equal(overlaps(a, { x: 5, z: 5, w: 1, d: 1, rot: 0 }), false);
  // a 2 x 1 turned a quarter reaches further in z than in x
  const tall = { x: 3, z: 1, w: 2, d: 1, rot: 90 };
  assert.equal(overlaps(tall, { x: 3, z: 2.2, w: 1, d: 1, rot: 0 }), true);
  assert.equal(overlaps({ ...tall, rot: 0 }, { x: 3, z: 2.2, w: 1, d: 1, rot: 0 }), false);
});

test('isValidPlacement needs the footprint inside the room and clear of the others', () => {
  const room = { w: 6, d: 4 };
  const others = [{ x: 3, z: 2, w: 1, d: 1, rot: 0 }];
  assert.equal(isValidPlacement({ x: 1, z: 1, w: 1, d: 1, rot: 0 }, others, room), true);
  assert.equal(isValidPlacement({ x: 0.2, z: 1, w: 1, d: 1, rot: 0 }, others, room), false); // half outside
  assert.equal(isValidPlacement({ x: 3.4, z: 2, w: 1, d: 1, rot: 0 }, others, room), false); // on top of another
  assert.equal(isValidPlacement({ x: 4, z: 2, w: 1, d: 1, rot: 0 }, others, room), true); // touching is fine
});

test('newEquipment is a full idle row that leaves size and colour to the catalog', () => {
  const row = newEquipment('microwave', 'r1', { x: 1.02, z: 1.98 }, 'a@b', NOW);
  assert.match(row.id, /^[0-9a-z]{8}$/);
  assert.deepEqual(
    [row.room_id, row.kind, row.name, row.x, row.z, row.rot, row.status, row.deleted, row.updated_by, row.updated_at],
    ['r1', 'microwave', 'Microwave', 1, 2, 0, 'idle', false, 'a@b', NOW],
  );
  assert.deepEqual([row.w, row.d, row.h, row.color, row.temp_c], [null, null, null, '', null]);
  assert.equal(newEquipment('microwave', 'r1', { x: 1, z: 1, rot: 90 }, 'a@b', NOW).rot, 90);
});

test('newEquipment can carry a custom item\'s name, archetype, size and colour', () => {
  const row = newEquipment('custom', 'r1', { x: 2, z: 2 }, 'a@b', NOW, { name: 'My rig', archetype: 'hood', w: 1.5, d: 0.8, h: 2, color: '#ff8800' });
  assert.deepEqual(
    [row.kind, row.name, row.archetype, row.w, row.d, row.h, row.color],
    ['custom', 'My rig', 'hood', 1.5, 0.8, 2, '#ff8800'],
  );
});

test('moveToRoom keeps the spot when it fits and otherwise centres the equipment', () => {
  const eq = { id: 'e1', room_id: 'r1', kind: 'microwave', x: 1, z: 1, rot: 0 };
  const fits = moveToRoom(eq, { id: 'r2', w: 6, d: 4 }, 'a@b', NOW);
  assert.deepEqual([fits.room_id, fits.x, fits.z, fits.updated_by, fits.updated_at], ['r2', 1, 1, 'a@b', NOW]);
  const far = moveToRoom({ ...eq, x: 5.8, z: 3.9 }, { id: 'r3', w: 3, d: 3 }, 'a@b', NOW);
  assert.deepEqual([far.room_id, far.x, far.z], ['r3', 1.5, 1.5]);
});
