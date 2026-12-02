import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, orphans } from '../src/model/store.js';
import { moveToRoom } from '../src/model/layout.js';
import {
  addBuilding, addFloor, addRoom, renamePlace, moveRoom, resizeRoom, roomsOverlap, deleteAllowed, cascadeDelete, moveAllEquipment,
} from '../src/model/places.js';

const NOW = '2026-12-02T10:00:00.000Z';
const row = (o) => ({ deleted: false, name: '', position: null, ...o });
const data = (extra = {}) => ({
  buildings: [row({ id: 'b1', name: 'Main', position: 1 })],
  floors: [row({ id: 'fB', building_id: 'b1', name: 'Basement', level: -1 }), row({ id: 'f0', building_id: 'b1', name: 'Ground', level: 0 })],
  rooms: [row({ id: 'r1', floor_id: 'f0', name: 'Lab', x: 0, z: 0, w: 6, d: 4, position: 1 })],
  equipment: [row({ id: 'e1', room_id: 'r1', kind: 'microwave', x: 1, z: 1, rot: 0 }), row({ id: 'e2', room_id: 'r1', kind: 'bench', x: 3, z: 3, rot: 0 })],
  contents: [
    row({ id: 'c1', equipment_id: 'e2', parent_id: '', type: 'drawer', label: 'Drawer' }),
    row({ id: 'c2', equipment_id: 'e2', parent_id: 'c1', type: 'box', label: 'Box' }),
  ],
  meta: [],
  ...extra,
});

test('addBuilding goes last and needs a name', () => {
  const b = addBuilding(data(), '  Annex ', 'a@b', NOW);
  assert.deepEqual([b.name, b.position, b.updated_by, b.updated_at, b.deleted], ['Annex', 2, 'a@b', NOW, false]);
  assert.match(b.id, /^[0-9a-z]{8}$/);
  assert.throws(() => addBuilding(data(), '  ', 'a@b', NOW), /name/i);
});

test('addFloor takes the next level above the highest, or 0 for the first floor', () => {
  assert.equal(addFloor(data(), 'b1', 'First', 'a@b', NOW).level, 1);
  assert.equal(addFloor(data({ floors: [] }), 'b1', 'Ground', 'a@b', NOW).level, 0);
  assert.equal(addFloor(data(), 'b1', 'First', 'a@b', NOW).building_id, 'b1');
  assert.throws(() => addFloor(data(), 'nope', 'X', 'a@b', NOW), /building/i);
});

test('addRoom lands at the first free spot along the back wall, in 0.25 m steps', () => {
  const r = addRoom(data(), 'f0', { name: 'Prep', w: 3, d: 3 }, 'a@b', NOW);
  assert.deepEqual([r.floor_id, r.name, r.x, r.z, r.w, r.d, r.position], ['f0', 'Prep', 6, 0, 3, 3, 2]);
  const gap = data({ rooms: [row({ id: 'r1', floor_id: 'f0', name: 'A', x: 0, z: 0, w: 2, d: 4, position: 1 }), row({ id: 'r2', floor_id: 'f0', name: 'B', x: 4.1, z: 0, w: 2, d: 4, position: 2 })] });
  assert.equal(addRoom(gap, 'f0', { name: 'C', w: 2, d: 2 }, 'a@b', NOW).x, 2, 'fits in the gap between A and B');
  assert.equal(addRoom(data({ rooms: [] }), 'f0', { name: 'First', w: 4, d: 4 }, 'a@b', NOW).x, 0);
  assert.throws(() => addRoom(data(), 'nope', { name: 'X', w: 1, d: 1 }, 'a@b', NOW), /floor/i);
});

test('rooms snap to 0.25 m and cannot shrink below 1 x 1', () => {
  const r = data().rooms[0];
  assert.equal(moveRoom(r, { x: 1.13, z: 0.4 }, 'a@b', NOW).x, 1.25);
  assert.equal(moveRoom(r, { x: 1.13, z: 0.4 }, 'a@b', NOW).z, 0.5);
  assert.deepEqual([moveRoom(r, { x: -3, z: -1 }, 'a@b', NOW).x, moveRoom(r, { x: -3, z: -1 }, 'a@b', NOW).z], [0, 0], 'never negative');
  const small = resizeRoom(r, { w: 0.1, d: 0.1 }, 'a@b', NOW);
  assert.deepEqual([small.w, small.d], [1, 1]);
  assert.deepEqual([resizeRoom(r, { w: 5.1, d: 3.9 }, 'a@b', NOW).w, resizeRoom(r, { w: 5.1, d: 3.9 }, 'a@b', NOW).d], [5, 4]);
  assert.equal(resizeRoom(r, { w: 5, d: 3 }, 'a@b', NOW).updated_by, 'a@b');
});

test('renamePlace trims and refuses an empty name', () => {
  assert.equal(renamePlace(data().rooms[0], ' Cold room ', 'a@b', NOW).name, 'Cold room');
  assert.throws(() => renamePlace(data().rooms[0], '', 'a@b', NOW), /name/i);
});

test('roomsOverlap: touching edges are fine', () => {
  const a = { x: 0, z: 0, w: 4, d: 4 };
  assert.equal(roomsOverlap(a, { x: 4, z: 0, w: 2, d: 4 }), false);
  assert.equal(roomsOverlap(a, { x: 3.5, z: 0, w: 2, d: 4 }), true);
  assert.equal(roomsOverlap(a, { x: 0, z: 4, w: 4, d: 1 }), false);
});

test('a place can be deleted only when nothing live is inside it', () => {
  const ix = buildIndex(data());
  assert.equal(deleteAllowed(ix, { kind: 'floor', id: 'f0' }), false);
  assert.equal(deleteAllowed(ix, { kind: 'floor', id: 'fB' }), true);
  assert.equal(deleteAllowed(ix, { kind: 'building', id: 'b1' }), false);
  const emptied = buildIndex(data({ rooms: [row({ id: 'r1', floor_id: 'f0', deleted: true })] }));
  assert.equal(deleteAllowed(emptied, { kind: 'floor', id: 'f0' }), true);
});

test('cascadeDelete soft-deletes a place and everything inside it', () => {
  const out = cascadeDelete(data(), { kind: 'floor', id: 'f0' }, 'a@b', NOW);
  const byTab = Object.fromEntries(Object.entries(Object.groupBy(out, (o) => o.tab)).map(([t, v]) => [t, v.map((o) => o.row.id).sort()]));
  assert.deepEqual(byTab, { floors: ['f0'], rooms: ['r1'], equipment: ['e1', 'e2'], contents: ['c1', 'c2'] });
  assert.ok(out.every((o) => o.row.deleted === true && o.row.updated_by === 'a@b' && o.row.updated_at === NOW));
  assert.equal(cascadeDelete(data(), { kind: 'room', id: 'r1' }, 'a@b', NOW).length, 5);
  assert.equal(cascadeDelete(data(), { kind: 'floor', id: 'fB' }, 'a@b', NOW).length, 1);
});

test('moveAllEquipment sends every machine in a room to another, keeping spots that fit', () => {
  const target = { id: 'r9', w: 2, d: 2 };
  const rows = moveAllEquipment(data(), 'r1', target, 'a@b', NOW);
  assert.deepEqual(rows.map((r) => r.id).sort(), ['e1', 'e2']);
  assert.ok(rows.every((r) => r.room_id === 'r9'));
  assert.deepEqual([rows.find((r) => r.id === 'e1').x, rows.find((r) => r.id === 'e1').z], [1, 1], 'the microwave fits where it was');
  assert.deepEqual([rows.find((r) => r.id === 'e2').x, rows.find((r) => r.id === 'e2').z], [1, 1], 'the bench does not fit, so it goes to the middle');
});

test('unplaced equipment can be moved onto a real room, which empties the unplaced list', () => {
  const d = data({ equipment: [row({ id: 'lost', room_id: 'gone', kind: 'microwave', x: 1, z: 1, rot: 0 })], contents: [] });
  assert.deepEqual(orphans(buildIndex(d)).map((r) => r.id), ['lost']);
  const fixed = moveToRoom(d.equipment[0], d.rooms[0], 'a@b', NOW);
  assert.deepEqual(orphans(buildIndex({ ...d, equipment: [fixed] })), []);
});
