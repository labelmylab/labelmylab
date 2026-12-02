import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../src/model/store.js';
import { containerSlots, boxesIn, itemsIn, boxLayout, slotOfContent, assignSlots, slotToXY } from '../src/model/slots.js';

test('assignSlots honours valid unique slots and fills the rest in order', () => {
  const slots = assignSlots([{ id: 'a', slot: 'B2' }, { id: 'b', slot: '' }, { id: 'c', slot: 'B2' }], '9x9');
  assert.deepEqual([slots.get('a'), slots.get('b'), slots.get('c')], ['B2', 'A1', 'A2'], 'a duplicate moves to the next free slot');
});

test('assignSlots treats slots outside the grid as unslotted and reports overflow as null', () => {
  const out = assignSlots([{ id: 'x', slot: 'Z9' }, { id: 'y', slot: 'J1' }], '9x9');
  assert.deepEqual([out.get('x'), out.get('y')], ['A1', 'A2']);
  const many = Array.from({ length: 82 }, (_, i) => ({ id: `i${i}`, slot: '' }));
  const all = assignSlots(many, '9x9');
  assert.equal(all.get('i80'), 'I9');
  assert.equal(all.get('i81'), null);
  assert.equal(assignSlots([{ id: 'q', slot: '' }], 'nonsense').get('q'), 'A1', 'a bad grid falls back to 9x9');
  assert.equal(assignSlots([{ id: 'j', slot: 'J10' }], '10x10').get('j'), 'J10');
});

test('slotToXY turns a slot name into grid coordinates', () => {
  assert.deepEqual(slotToXY('B3', '9x9'), { col: 2, row: 1 });
  assert.deepEqual(slotToXY('a1', '9x9'), { col: 0, row: 0 });
  assert.equal(slotToXY('J1', '9x9'), null);
  assert.deepEqual(slotToXY('J10', '10x10'), { col: 9, row: 9 });
  assert.equal(slotToXY('', '9x9'), null);
  assert.deepEqual(slotToXY('B3', 'weird'), { col: 2, row: 1 }, 'a bad grid falls back to 9x9');
});

const row = (o) => ({ deleted: false, label: '', notes: '', owner: '', position: null, ...o });
const base = (contents) => ({
  buildings: [row({ id: 'b', name: 'B' })],
  floors: [row({ id: 'f', building_id: 'b', name: 'F', level: 0 })],
  rooms: [row({ id: 'r', floor_id: 'f', name: 'R' })],
  equipment: [row({ id: 'e', room_id: 'r', name: 'Freezer' })],
  contents,
  meta: [],
});
const c = (id, type, parent_id, position, extra = {}) => row({ id, equipment_id: 'e', parent_id, type, label: id, position, ...extra });

test('containerSlots lists drawers and shelves in order, flattening racks into their drawers', () => {
  const ix = buildIndex(base([
    c('rack1', 'rack', '', 2),
    c('d2', 'drawer', 'rack1', 2),
    c('d1', 'drawer', 'rack1', 1),
    c('rack0', 'rack', '', 1),          // no drawers: the rack itself is one slot
    c('dx', 'drawer', '', 3),
    c('boxRoot', 'box', '', 4),          // boxes and items at the root are not slots
    c('itemRoot', 'item', '', 5),
    c('gone', 'drawer', '', 6, { deleted: true }),
  ]));
  assert.deepEqual(containerSlots(ix, 'e'), ['rack0', 'd1', 'd2', 'dx']);
});

test('containerSlots of an unknown or empty equipment is empty', () => {
  assert.deepEqual(containerSlots(buildIndex(base([])), 'e'), []);
  assert.deepEqual(containerSlots(buildIndex(base([])), 'nope'), []);
});

test('boxesIn returns only live boxes directly inside a container, in order', () => {
  const ix = buildIndex(base([
    c('d1', 'drawer', '', 1),
    c('b2', 'box', 'd1', 2),
    c('b1', 'box', 'd1', 1),
    c('i1', 'item', 'd1', 3),
    c('bx', 'box', 'd1', 4, { deleted: true }),
    c('b3', 'box', 'b1', 1), // a box inside a box is not "directly inside the drawer"
  ]));
  assert.deepEqual(boxesIn(ix, 'd1').map((b) => b.id), ['b1', 'b2']);
});

test('itemsIn returns the live items of a box in order', () => {
  const ix = buildIndex(base([c('d1', 'drawer', '', 1), c('b1', 'box', 'd1', 1), c('i2', 'item', 'b1', 2), c('i1', 'item', 'b1', 1), c('x', 'item', 'b1', 3, { deleted: true })]));
  assert.deepEqual(itemsIn(ix, 'b1').map((i) => i.id), ['i1', 'i2']);
});

test('slotOfContent finds the slot a box or drawer lives in', () => {
  const ix = buildIndex(base([c('rack1', 'rack', '', 1), c('d1', 'drawer', 'rack1', 1), c('b1', 'box', 'd1', 1), c('i1', 'item', 'b1', 1)]));
  assert.equal(slotOfContent(ix, 'b1'), 'd1');
  assert.equal(slotOfContent(ix, 'd1'), 'd1');
  assert.equal(slotOfContent(ix, 'i1'), 'd1');
  assert.equal(slotOfContent(ix, 'nope'), null);
});

test('slotOfContent survives a parent loop', () => {
  const ix = buildIndex(base([c('a', 'box', 'b', 1), c('b', 'box', 'a', 1)]));
  assert.equal(slotOfContent(ix, 'a'), null);
});

test('boxLayout packs boxes row by row from the back-left and reports overflow', () => {
  const { positions, overflow } = boxLayout(3, 0.68, 0.68);
  assert.equal(positions.length, 3);
  assert.equal(overflow, 0);
  assert.ok(positions[0].x < positions[1].x && positions[0].z === positions[1].z, 'fills a row left to right');
  for (const p of positions) {
    assert.ok(Math.abs(p.x) <= 0.34 && Math.abs(p.z) <= 0.34, 'inside the drawer');
  }
  const many = boxLayout(100, 0.68, 0.68);
  assert.ok(many.positions.length < 100);
  assert.equal(many.positions.length + many.overflow, 100);
  assert.ok(many.positions.at(-1).z > many.positions[0].z, 'later rows are further forward');
});

test('5,000 items: finding the slots is still instant', () => {
  const contents = [c('d1', 'drawer', '', 1)];
  for (let i = 0; i < 5000; i++) contents.push(c(`i${i}`, 'item', 'd1', i));
  const ix = buildIndex(base(contents));
  const t0 = performance.now();
  const slots = containerSlots(ix, 'e');
  const ms = performance.now() - t0;
  assert.deepEqual(slots, ['d1']);
  assert.ok(ms < 10, `took ${ms.toFixed(2)} ms`);
});
