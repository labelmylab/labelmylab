import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockSheets } from '../src/sync/mockSheets.js';
import { TABS } from '../src/model/schema.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test('a fresh mock sheet has no tabs until initialised, then holds the seed place', async () => {
  const mock = createMockSheets({ storage: memStorage() });
  const first = await mock.load();
  assert.deepEqual(first.missing.sort(), Object.keys(TABS).sort());
  await mock.initialise();
  const { data, missing } = await mock.load();
  assert.deepEqual(missing, []);
  assert.equal(data.buildings[0].name, 'Main');
  assert.equal(data.floors[0].name, 'Ground');
  assert.equal(data.floors[0].level, 0);
  assert.deepEqual([data.rooms[0].name, data.rooms[0].w, data.rooms[0].d], ['Lab', 6, 4]);
  assert.equal(data.rooms[0].floor_id, data.floors[0].id);
});

test('writes are shared between instances on the same storage', async () => {
  const storage = memStorage();
  const a = createMockSheets({ storage });
  const b = createMockSheets({ storage });
  await a.initialise();
  const res = await a.upsert('equipment', { id: 'e1', room_id: 'r', kind: 'microwave', name: 'Micro', x: 1 }, null);
  assert.equal(res.ok, true);
  assert.match(res.row.updated_at, /^\d{4}-\d{2}-\d{2}T/);
  const { data } = await b.load();
  assert.deepEqual([data.equipment[0].name, data.equipment[0].x, data.equipment[0].deleted], ['Micro', 1, false]);
});

test('a stale base is a conflict that returns the server row; a current base writes', async () => {
  const mock = createMockSheets({ storage: memStorage() });
  await mock.initialise();
  const created = (await mock.upsert('equipment', { id: 'e1', name: 'One' }, null)).row;
  const changed = (await mock.upsert('equipment', { ...created, name: 'Two', updated_at: '2030-01-01T00:00:00.000Z' }, created.updated_at)).row;
  const stale = await mock.upsert('equipment', { ...created, name: 'Three' }, created.updated_at);
  assert.deepEqual([stale.ok, stale.reason, stale.server.name], [false, 'conflict', 'Two']);
  const ok = await mock.upsert('equipment', { ...changed, name: 'Four' }, changed.updated_at);
  assert.equal(ok.ok, true);
});

test('creating an id that already exists is a conflict', async () => {
  const mock = createMockSheets({ storage: memStorage() });
  await mock.initialise();
  await mock.upsert('equipment', { id: 'e1', name: 'One' }, null);
  const dup = await mock.upsert('equipment', { id: 'e1', name: 'Again' }, null);
  assert.deepEqual([dup.ok, dup.reason], [false, 'conflict']);
});

test('readonly mock refuses every write', async () => {
  const storage = memStorage();
  await createMockSheets({ storage }).initialise();
  const mock = createMockSheets({ storage, readonly: true });
  const res = await mock.upsert('equipment', { id: 'e1' }, null);
  assert.deepEqual([res.ok, res.reason], [false, 'readonly']);
});

test('soft delete keeps the row but marks it deleted', async () => {
  const mock = createMockSheets({ storage: memStorage() });
  await mock.initialise();
  const row = (await mock.upsert('equipment', { id: 'e1', name: 'One' }, null)).row;
  await mock.upsert('equipment', { ...row, deleted: true, updated_at: '2031-01-01T00:00:00.000Z' }, row.updated_at);
  const { data } = await mock.load();
  assert.equal(data.equipment.length, 1);
  assert.equal(data.equipment[0].deleted, true);
});
