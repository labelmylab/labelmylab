import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../src/model/store.js';
import { landing, remember, fallbackPlace, trailRefs } from '../src/nav.js';
import { fitZoom, buildingExtent, floorExtent } from '../src/scene/levels.js';

const row = (o) => ({ deleted: false, name: '', position: null, ...o });
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const data = (extra = {}) => ({
  buildings: [row({ id: 'b1', name: 'Main', position: 1 }), row({ id: 'b2', name: 'Annex', position: 2 })],
  floors: [
    row({ id: 'fB', building_id: 'b1', name: 'Basement', level: -1 }),
    row({ id: 'f0', building_id: 'b1', name: 'Ground', level: 0 }),
    row({ id: 'f1', building_id: 'b1', name: 'First', level: 1 }),
    row({ id: 'g0', building_id: 'b2', name: 'Annex ground', level: 0 }),
  ],
  rooms: [
    row({ id: 'rB', floor_id: 'fB', name: 'Store', x: 0, z: 0, w: 4, d: 3, position: 1 }),
    row({ id: 'r1', floor_id: 'f0', name: 'Cold room', x: 0, z: 0, w: 6, d: 4, position: 1 }),
    row({ id: 'r2', floor_id: 'f0', name: 'Prep', x: 6, z: 0, w: 3, d: 4, position: 2 }),
    row({ id: 'r3', floor_id: 'g0', name: 'Annex lab', x: 0, z: 0, w: 5, d: 5, position: 1 }),
  ],
  equipment: [], contents: [], meta: [],
  ...extra,
});

test('landing returns the remembered place for that sheet when it still exists', () => {
  const s = memStorage();
  const ix = buildIndex(data());
  remember(s, 'sheetA', { kind: 'room', id: 'r3' });
  assert.deepEqual(landing(s, 'sheetA', ix), { kind: 'room', id: 'r3' });
  assert.deepEqual(landing(s, 'sheetB', ix), { kind: 'room', id: 'r1' }, 'another sheet has its own memory');
});

test('landing falls back to the first room on the ground floor, then to the campus', () => {
  const ix = buildIndex(data());
  assert.deepEqual(landing(memStorage(), 's', ix), { kind: 'room', id: 'r1' });
  const s = memStorage();
  remember(s, 's', { kind: 'room', id: 'gone' });
  assert.deepEqual(landing(s, 's', ix), { kind: 'room', id: 'r1' }, 'the remembered room was deleted');
  assert.deepEqual(landing(memStorage(), 's', buildIndex(data({ rooms: [] }))), { kind: 'campus' });
});

test('landing and remember survive storage that throws or holds junk', () => {
  const ix = buildIndex(data());
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(landing(throwing, 's', ix), { kind: 'room', id: 'r1' });
  assert.doesNotThrow(() => remember(throwing, 's', { kind: 'campus' }));
  const junk = { getItem: () => '{not json', setItem() {} };
  assert.deepEqual(landing(junk, 's', ix), { kind: 'room', id: 'r1' });
});

test('trailRefs lists campus down to the place', () => {
  const ix = buildIndex(data());
  assert.deepEqual(trailRefs(ix, { kind: 'room', id: 'r1' }), [
    { kind: 'campus' }, { kind: 'building', id: 'b1' }, { kind: 'floor', id: 'f0' }, { kind: 'room', id: 'r1' },
  ]);
  assert.deepEqual(trailRefs(ix, { kind: 'campus' }), [{ kind: 'campus' }]);
});

test('fallbackPlace climbs to the nearest place that still exists', () => {
  const trail = [{ kind: 'campus' }, { kind: 'building', id: 'b1' }, { kind: 'floor', id: 'f0' }, { kind: 'room', id: 'r1' }];
  assert.deepEqual(fallbackPlace(buildIndex(data()), trail), { kind: 'room', id: 'r1' });
  assert.deepEqual(fallbackPlace(buildIndex(data({ rooms: data().rooms.filter((r) => r.id !== 'r1') })), trail), { kind: 'floor', id: 'f0' });
  const noFloor = data({ rooms: [], floors: data().floors.filter((f) => f.id !== 'f0') });
  assert.deepEqual(fallbackPlace(buildIndex(noFloor), trail), { kind: 'building', id: 'b1' });
  assert.deepEqual(fallbackPlace(buildIndex(data({ buildings: [], floors: [], rooms: [] })), trail), { kind: 'campus' });
});

test('floorExtent and buildingExtent are the bounding boxes of the rooms', () => {
  const ix = buildIndex(data());
  assert.deepEqual(floorExtent(ix, 'f0'), { w: 9, d: 4 });
  assert.deepEqual(floorExtent(ix, 'nope'), { w: 6, d: 4 }, 'an empty or unknown floor gets a default footprint');
  assert.deepEqual(buildingExtent(ix, 'b1'), { w: 9, d: 4, levels: 3 });
  assert.deepEqual(buildingExtent(ix, 'b2'), { w: 5, d: 5, levels: 1 });
});

test('fitZoom shrinks as places grow and stays in bounds', () => {
  assert.ok(fitZoom(6, 4, 0) > fitZoom(60, 40, 0));
  assert.ok(fitZoom(6, 4, 3) < fitZoom(6, 4, 0));
  for (const [w, d, h] of [[0.1, 0.1, 0], [6, 4, 0], [500, 500, 50]]) {
    const z = fitZoom(w, d, h);
    assert.ok(z >= 0.15 && z <= 2.5, `${w}x${d}x${h} -> ${z}`);
  }
});
