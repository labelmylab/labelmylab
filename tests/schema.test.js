import test from 'node:test';
import assert from 'node:assert/strict';
import { TABS, idColumn, rowsToObjects, objectToRow, newId, nowIso } from '../src/model/schema.js';

test('TABS headers match the spec exactly', () => {
  assert.deepEqual(TABS.buildings, ['id', 'name', 'position', 'updated_at', 'updated_by', 'deleted']);
  assert.deepEqual(TABS.floors, ['id', 'building_id', 'name', 'level', 'updated_at', 'updated_by', 'deleted']);
  assert.deepEqual(TABS.rooms, ['id', 'floor_id', 'name', 'x', 'z', 'w', 'd', 'position', 'updated_at', 'updated_by', 'deleted']);
  assert.deepEqual(TABS.equipment, [
    'id', 'room_id', 'kind', 'name', 'x', 'z', 'rot', 'w', 'd', 'h', 'color', 'archetype', 'temp_c', 'owner',
    'notes', 'status', 'running_label', 'run_user', 'run_start', 'run_end', 'updated_at', 'updated_by', 'deleted',
  ]);
  assert.deepEqual(TABS.contents, [
    'id', 'equipment_id', 'parent_id', 'type', 'label', 'notes', 'owner', 'position', 'category', 'cas', 'concentration',
    'state', 'quantity', 'unit', 'min_qty', 'lot', 'supplier', 'catalog_no', 'received', 'expiry', 'hazard', 'sds_url',
    'slot', 'grid', 'updated_at', 'updated_by', 'deleted',
  ]);
  assert.deepEqual(TABS.log, ['id', 'content_id', 'action', 'delta', 'unit', 'qty_after', 'note', 'updated_at', 'updated_by', 'deleted']);
  assert.deepEqual(TABS.meta, ['key', 'value', 'updated_at', 'updated_by']);
});

test('inventory quantities are numeric and expiry stays text', () => {
  const { objects } = rowsToObjects('contents', [
    ['id', 'quantity', 'min_qty', 'unit', 'expiry', 'hazard'],
    ['a', '2.5', '', 'L', '2026-12-31', 'flammable,toxic'],
    ['b', 'lots', '1', 'g', '', ''],
  ]);
  assert.equal(objects[0].quantity, 2.5);
  assert.equal(objects[0].min_qty, null);
  assert.equal(objects[0].expiry, '2026-12-31');
  assert.equal(objects[1].quantity, null);
  const log = rowsToObjects('log', [['id', 'delta', 'qty_after'], ['l1', '-0.5', '1.5']]).objects[0];
  assert.equal(log.delta, -0.5);
  assert.equal(log.qty_after, 1.5);
});

test('idColumn is key for meta and id otherwise', () => {
  assert.equal(idColumn('meta'), 'key');
  assert.equal(idColumn('equipment'), 'id');
});

test('rowsToObjects maps by the sheet header, coerces numbers, skips missing and duplicate ids', () => {
  const { objects, skipped } = rowsToObjects('equipment', [
    ['name', 'id', 'x'],
    ['Fridge', 'a1', '2.5'],
    ['Bad', '', '1'],
    ['Dup', 'a1', '3'],
    ['Ok', 'b2', ''],
  ]);
  assert.equal(skipped, 2);
  assert.equal(objects.length, 2);
  assert.equal(objects[0].id, 'a1');
  assert.equal(objects[0].name, 'Fridge');
  assert.equal(objects[0].x, 2.5);
  assert.equal(objects[0].kind, '');       // absent string column defaults to ''
  assert.equal(objects[0].z, null);        // absent numeric column defaults to null
  assert.equal(objects[0].deleted, false);
  assert.equal(objects[1].x, null);        // blank numeric cell
});

test('rowsToObjects accepts real numbers and treats junk numeric text as null', () => {
  const { objects } = rowsToObjects('equipment', [['id', 'x', 'z'], ['a', 4, 'abc']]);
  assert.equal(objects[0].x, 4);
  assert.equal(objects[0].z, null);
});

test('rowsToObjects reads deleted flags', () => {
  const { objects } = rowsToObjects('rooms', [['id', 'deleted'], ['a', '1'], ['b', ''], ['c', '0'], ['d', 1]]);
  assert.deepEqual(objects.map((o) => o.deleted), [true, false, false, true]);
});

test('rowsToObjects keys meta by key', () => {
  const { objects, skipped } = rowsToObjects('meta', [['key', 'value'], ['lab_name', 'Bhadra'], ['', 'x']]);
  assert.equal(objects[0].key, 'lab_name');
  assert.equal(objects[0].value, 'Bhadra');
  assert.equal(skipped, 1);
});

test('rowsToObjects on an empty sheet returns nothing', () => {
  assert.deepEqual(rowsToObjects('rooms', []), { objects: [], skipped: 0 });
  assert.deepEqual(rowsToObjects('rooms', [['id', 'name']]), { objects: [], skipped: 0 });
});

test('objectToRow writes known columns and preserves unknown ones', () => {
  assert.deepEqual(
    objectToRow(['id', 'mine', 'name'], { id: 'z', name: 'N' }, ['old', 'keep-me', 'old']),
    ['z', 'keep-me', 'N'],
  );
});

test('objectToRow writes null as blank, booleans as 1 or blank, and blanks unknown columns without existing', () => {
  assert.deepEqual(
    objectToRow(['id', 'x', 'deleted', 'mine'], { id: 'a', x: null, deleted: true }),
    ['a', '', '1', ''],
  );
  assert.deepEqual(objectToRow(['id', 'deleted'], { id: 'a', deleted: false }), ['a', '']);
});

test('newId makes unique 8-char base36 ids and nowIso is ISO UTC', () => {
  const ids = new Set();
  for (let i = 0; i < 1000; i++) {
    const id = newId();
    assert.match(id, /^[0-9a-z]{8}$/);
    ids.add(id);
  }
  assert.equal(ids.size, 1000);
  assert.match(nowIso(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});
