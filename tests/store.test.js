import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, childrenOf, breadcrumb, rollup, search, blockers, orphans, getRow, locate } from '../src/model/store.js';

test('locate finds the room and equipment around anything, and nothing for an orphan', () => {
  const ix = buildIndex(fixture({ contents: [...fixture().contents, row({ id: 'lost', equipment_id: 'e1', parent_id: 'nowhere', type: 'item', label: 'Lost' })] }));
  assert.deepEqual(locate(ix, { kind: 'content', id: 'c4' }), { ref: { kind: 'content', id: 'c4' }, roomId: 'r1', equipmentId: 'e1' });
  assert.deepEqual(locate(ix, { kind: 'equipment', id: 'e3' }), { ref: { kind: 'equipment', id: 'e3' }, roomId: 'r2', equipmentId: 'e3' });
  assert.deepEqual(locate(ix, { kind: 'room', id: 'r1' }), { ref: { kind: 'room', id: 'r1' }, roomId: 'r1', equipmentId: null });
  assert.deepEqual(locate(ix, { kind: 'content', id: 'lost' }), { ref: { kind: 'content', id: 'lost' }, roomId: null, equipmentId: null });
});

const now = Date.parse('2026-12-02T10:00:00Z');
const FUTURE = '2026-12-02T11:00:00Z';
const PAST = '2026-12-02T09:00:00Z';

const row = (o) => ({ deleted: false, name: '', label: '', notes: '', owner: '', position: null, ...o });

function fixture(extra = {}) {
  return {
    buildings: [row({ id: 'b1', name: 'Main', position: 1 })],
    floors: [
      row({ id: 'f1', building_id: 'b1', name: 'First', level: 1 }),
      row({ id: 'f0', building_id: 'b1', name: 'Ground', level: 0 }),
      row({ id: 'fm1', building_id: 'b1', name: 'Basement', level: -1 }),
    ],
    rooms: [
      row({ id: 'r1', floor_id: 'f0', name: 'Cold room', position: 1 }),
      row({ id: 'r2', floor_id: 'f1', name: 'Tissue culture', position: 1 }),
    ],
    equipment: [
      row({ id: 'e1', room_id: 'r1', name: '-80 freezer', status: 'running', run_end: FUTURE }),
      row({ id: 'e2', room_id: 'r1', name: 'Microwave', status: 'running', run_end: PAST }),
      row({ id: 'e3', room_id: 'r2', name: 'Centrifuge', status: 'running', run_end: FUTURE }),
    ],
    contents: [
      row({ id: 'c1', equipment_id: 'e1', parent_id: '', type: 'rack', label: 'Rack 1', position: 1 }),
      row({ id: 'c2', equipment_id: 'e1', parent_id: 'c1', type: 'drawer', label: 'Drawer 2', position: 1 }),
      row({ id: 'c3', equipment_id: 'e1', parent_id: 'c2', type: 'box', label: 'Box 7', position: 1 }),
      row({ id: 'c4', equipment_id: 'e1', parent_id: 'c3', type: 'item', label: 'pUC19 plasmid', position: 1 }),
    ],
    meta: [],
    ...extra,
  };
}

test('search returns the full path from the building down, with room and equipment ids', () => {
  const ix = buildIndex(fixture());
  const [hit] = search(ix, 'plasmid');
  assert.deepEqual(hit.path, ['Main', 'Ground', 'Cold room', '-80 freezer', 'Rack 1', 'Drawer 2', 'Box 7', 'pUC19 plasmid']);
  assert.equal(hit.roomId, 'r1');
  assert.equal(hit.equipmentId, 'e1');
  assert.deepEqual(hit.ref, { kind: 'content', id: 'c4' });
});

test('search is case-insensitive, covers equipment and places, and ignores empty queries', () => {
  const ix = buildIndex(fixture());
  assert.deepEqual(search(ix, 'MICROWAVE').map((h) => h.ref), [{ kind: 'equipment', id: 'e2' }]);
  assert.deepEqual(search(ix, 'tissue')[0].ref, { kind: 'room', id: 'r2' });
  assert.equal(search(ix, 'tissue')[0].roomId, 'r2');
  assert.equal(search(ix, 'tissue')[0].equipmentId, null);
  assert.deepEqual(search(ix, ''), []);
  assert.deepEqual(search(ix, '   '), []);
});

test('breadcrumb runs from campus to the node', () => {
  const ix = buildIndex(fixture());
  assert.deepEqual(breadcrumb(ix, { kind: 'room', id: 'r1' }).map((c) => c.name), ['Campus', 'Main', 'Ground', 'Cold room']);
  assert.deepEqual(breadcrumb(ix, { kind: 'campus' }).map((c) => c.name), ['Campus']);
  assert.deepEqual(breadcrumb(ix, { kind: 'content', id: 'c3' }).map((c) => c.name),
    ['Campus', 'Main', 'Ground', 'Cold room', '-80 freezer', 'Rack 1', 'Drawer 2', 'Box 7']);
});

test('rollup counts running and done equipment under any place', () => {
  const ix = buildIndex(fixture());
  assert.deepEqual(rollup(ix, { kind: 'building', id: 'b1' }, now), { running: 2, done: 1 });
  assert.deepEqual(rollup(ix, { kind: 'campus' }, now), { running: 2, done: 1 });
  assert.deepEqual(rollup(ix, { kind: 'room', id: 'r1' }, now), { running: 1, done: 1 });
  assert.deepEqual(rollup(ix, { kind: 'floor', id: 'f1' }, now), { running: 1, done: 0 });
  assert.deepEqual(rollup(ix, { kind: 'equipment', id: 'e2' }, now), { running: 0, done: 1 });
});

test('storage never counts as running, even if a hand-edited row says so', () => {
  const data = fixture();
  data.equipment.push(row({ id: 'fz', room_id: 'r1', kind: 'freezer_upright_m80', name: 'Freezer', status: 'running', run_end: FUTURE }));
  const ix = buildIndex(data);
  assert.deepEqual(rollup(ix, { kind: 'room', id: 'r1' }, now), { running: 1, done: 1 });
  assert.deepEqual(rollup(ix, { kind: 'equipment', id: 'fz' }, now), { running: 0, done: 0 });
});

test('blockers counts live children, and deleted rows no longer block', () => {
  const data = fixture();
  assert.equal(blockers(buildIndex(data), { kind: 'room', id: 'r1' }), 2);
  data.equipment[0].deleted = true;
  data.equipment[1].deleted = true;
  assert.equal(blockers(buildIndex(data), { kind: 'room', id: 'r1' }), 0);
});

test('children are ordered: floors by level, rooms and contents by position', () => {
  const data = fixture();
  data.rooms.push(row({ id: 'r3', floor_id: 'f0', name: 'Prep', position: 0 }));
  data.contents.push(row({ id: 'c5', equipment_id: 'e1', parent_id: '', type: 'rack', label: 'Rack 0', position: 0 }));
  const ix = buildIndex(data);
  assert.deepEqual(childrenOf(ix, { kind: 'building', id: 'b1' }).map((f) => f.level), [-1, 0, 1]);
  assert.deepEqual(childrenOf(ix, { kind: 'floor', id: 'f0' }).map((r) => r.id), ['r3', 'r1']);
  assert.deepEqual(childrenOf(ix, { kind: 'equipment', id: 'e1' }).map((c) => c.id), ['c5', 'c1']);
  assert.deepEqual(childrenOf(ix, { kind: 'campus' }).map((b) => b.id), ['b1']);
});

test('getRow returns the live row for a ref, or null', () => {
  const ix = buildIndex(fixture());
  assert.equal(getRow(ix, { kind: 'room', id: 'r1' }).name, 'Cold room');
  assert.equal(getRow(ix, { kind: 'room', id: 'nope' }), null);
  assert.equal(getRow(ix, { kind: 'campus' }), null);
});

test('orphans and cycles do not hang or throw, and are listed', () => {
  const data = fixture();
  data.equipment.push(row({ id: 'lost', room_id: 'gone', name: 'Lost fridge' }));
  data.contents.push(
    row({ id: 'ca', equipment_id: 'e1', parent_id: 'cb', type: 'box', label: 'Loop A' }),
    row({ id: 'cb', equipment_id: 'e1', parent_id: 'ca', type: 'box', label: 'Loop B' }),
    row({ id: 'cm', equipment_id: 'e1', parent_id: 'deleted-one', type: 'box', label: 'Missing parent' }),
  );
  const ix = buildIndex(data);
  const refs = orphans(ix).map((r) => `${r.kind}:${r.id}`).sort();
  assert.deepEqual(refs, ['content:ca', 'content:cb', 'content:cm', 'equipment:lost']);
  assert.ok(Array.isArray(search(ix, 'loop')));
  assert.equal(search(ix, 'loop').length, 2);
  assert.deepEqual(breadcrumb(ix, { kind: 'content', id: 'ca' }).map((c) => c.name)[0], 'Campus');
  // healthy data has no orphans
  assert.deepEqual(orphans(buildIndex(fixture())), []);
});

test('children of an orphaned parent are not reachable from the tree', () => {
  const data = fixture();
  data.equipment.push(row({ id: 'lost', room_id: 'gone', name: 'Lost fridge' }));
  const ix = buildIndex(data);
  assert.equal(childrenOf(ix, { kind: 'room', id: 'gone' }).length, 0);
  assert.equal(rollup(ix, { kind: 'campus' }, now).running, 2); // lost fridge is idle anyway; no crash
});

test('5,000 items: index and search stay fast and find the right row', () => {
  const contents = [];
  for (let b = 0; b < 50; b++) {
    contents.push(row({ id: `box${b}`, equipment_id: 'e1', parent_id: '', type: 'box', label: `Box ${b}`, position: b }));
    for (let i = 0; i < 100; i++) {
      const n = b * 100 + i;
      contents.push(row({ id: `i${n}`, equipment_id: 'e1', parent_id: `box${b}`, type: 'item', label: `item ${n}`, position: i }));
    }
  }
  const data = fixture({ contents });
  const t0 = performance.now();
  const ix = buildIndex(data);
  const hits = search(ix, 'item 4999');
  const ms = performance.now() - t0;
  assert.ok(ms < 100, `took ${ms.toFixed(1)} ms`);
  assert.equal(hits[0].ref.id, 'i4999');
  assert.equal(hits[0].path.at(-2), 'Box 49');
});
