import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../src/model/store.js';
import { COLUMNS, inventoryRows, filterRows, sortRows, toCsv } from '../src/model/inventoryview.js';

const NOW = Date.parse('2026-12-02T10:00:00Z');
const row = (o) => ({ deleted: false, name: '', label: '', notes: '', owner: '', position: null, quantity: null, min_qty: null, unit: '', expiry: '', hazard: '', cas: '', lot: '', supplier: '', catalog_no: '', ...o });
const item = (id, equipment_id, label, extra = {}) => row({ id, equipment_id, parent_id: '', type: 'item', label, position: 1, ...extra });

const data = () => ({
  buildings: [row({ id: 'b', name: 'Main', position: 1 })],
  floors: [row({ id: 'f', building_id: 'b', name: 'Ground', level: 0 })],
  rooms: [row({ id: 'rA', floor_id: 'f', name: 'Cold room', position: 1 }), row({ id: 'rB', floor_id: 'f', name: 'Prep', position: 2 })],
  equipment: [row({ id: 'fridge', room_id: 'rA', kind: 'fridge_4', name: 'Fridge' }), row({ id: 'cab', room_id: 'rB', kind: 'flammables_cabinet', name: 'Cabinet' })],
  contents: [
    item('i1', 'fridge', 'Acetone', { quantity: 2, unit: 'L', cas: '67-64-1', min_qty: 0.5, hazard: 'flammable', supplier: 'Sigma', catalog_no: 'A1', owner: 'priya@lab', expiry: '2027-06-01' }),
    item('i2', 'fridge', 'Ethanol', { quantity: 0.2, unit: 'L', min_qty: 1, owner: 'sam@lab', expiry: '2026-12-15', supplier: 'Merck', catalog_no: 'E9' }),
    item('i3', 'cab', 'Tris', { quantity: 0, unit: 'g', min_qty: 5, owner: 'priya@lab' }),
    item('i4', 'cab', 'Sodium chloride', { quantity: 500, unit: 'g', owner: 'sam@lab', expiry: '2026-01-01', lot: 'L77' }),
    item('i5', 'cab', 'Tubes', { quantity: 12, unit: 'vials' }),
    item('gone', 'cab', 'Deleted thing', { quantity: 1, unit: 'g', deleted: true }),
    item('lost', 'cab', 'Lost thing', { parent_id: 'nowhere', quantity: 1, unit: 'g' }),
    row({ id: 'box', equipment_id: 'cab', parent_id: '', type: 'box', label: 'A box', position: 2 }),
  ],
  meta: [],
});
const rows = () => inventoryRows(buildIndex(data()), NOW);
const ids = (rs) => rs.map((r) => r.ref.id);

test('one row per live, placed item with its path, status and text', () => {
  const rs = rows();
  assert.deepEqual(ids(rs).sort(), ['i1', 'i2', 'i3', 'i4', 'i5']);
  const acetone = rs.find((r) => r.ref.id === 'i1');
  assert.deepEqual(acetone.path, ['Main', 'Ground', 'Cold room', 'Fridge', 'Acetone']);
  assert.deepEqual([acetone.name, acetone.qty, acetone.unit, acetone.qtyText, acetone.roomId, acetone.equipmentId], ['Acetone', 2, 'L', '2 L', 'rA', 'fridge']);
  assert.deepEqual([acetone.stockStatus, acetone.expiryStatus, acetone.hazards], ['ok', 'ok', ['flammable']]);
  assert.deepEqual([acetone.owner, acetone.supplier, acetone.catalog_no, acetone.cas], ['priya@lab', 'Sigma', 'A1', '67-64-1']);
  assert.equal(rs.find((r) => r.ref.id === 'i3').stockStatus, 'out');
  assert.equal(rs.find((r) => r.ref.id === 'i2').expiryStatus, 'soon');
  assert.equal(rs.find((r) => r.ref.id === 'i4').expiryStatus, 'expired');
  assert.equal(rs.find((r) => r.ref.id === 'i5').qtyText, '12 vials');
});

test('filters combine with AND', () => {
  const rs = rows();
  assert.deepEqual(ids(filterRows(rs, { low: true })).sort(), ['i2', 'i3']);
  assert.deepEqual(ids(filterRows(rs, { expiring: true })), ['i2']);
  assert.deepEqual(ids(filterRows(rs, { expired: true })), ['i4']);
  assert.deepEqual(ids(filterRows(rs, { hazard: 'flammable' })), ['i1']);
  assert.deepEqual(ids(filterRows(rs, { roomId: 'rB' })).sort(), ['i3', 'i4', 'i5']);
  assert.deepEqual(ids(filterRows(rs, { owner: 'SAM@lab' })).sort(), ['i2', 'i4']);
  assert.deepEqual(ids(filterRows(rs, { text: '67-64' })), ['i1'], 'text matches CAS');
  assert.deepEqual(ids(filterRows(rs, { text: 'l77' })), ['i4'], 'text matches lot');
  assert.deepEqual(ids(filterRows(rs, { text: 'merck' })), ['i2'], 'text matches supplier');
  assert.deepEqual(ids(filterRows(rs, { text: 'prep' })).sort(), ['i3', 'i4', 'i5'], 'text matches the path');
  assert.deepEqual(ids(filterRows(rs, { low: true, owner: 'priya@lab' })), ['i3']);
  assert.deepEqual(ids(filterRows(rs, {})).length, 5);
  assert.deepEqual(ids(filterRows(rs, { text: '  ' })).length, 5);
});

test('sorting puts blanks last in both directions', () => {
  const rs = rows();
  assert.deepEqual(ids(sortRows(rs, 'qty', 'asc')), ['i3', 'i2', 'i1', 'i5', 'i4']); // 0, 0.2, 2, 12, 500 (the number as typed)
  assert.deepEqual(ids(sortRows(rs, 'qty', 'desc')), ['i4', 'i5', 'i1', 'i2', 'i3']);
  assert.deepEqual(ids(sortRows(rs, 'expiry', 'asc')).slice(0, 3), ['i4', 'i2', 'i1']);
  assert.deepEqual(ids(sortRows(rs, 'expiry', 'asc')).slice(3).sort(), ['i3', 'i5'], 'items without an expiry come last');
  assert.deepEqual(ids(sortRows(rs, 'expiry', 'desc')).slice(0, 3), ['i1', 'i2', 'i4']);
  assert.deepEqual(ids(sortRows(rs, 'name', 'asc')), ['i1', 'i2', 'i4', 'i3', 'i5']);
  assert.deepEqual(ids(sortRows(rs, 'owner', 'asc')).slice(-1), ['i5'], 'no owner sorts last');
  assert.deepEqual(rs.map((r) => r.ref.id), ids(rows()), 'sorting does not reorder the input');
});

test('a quantity missing from the sheet sorts last, not first', () => {
  const d = data();
  d.contents.push(item('i6', 'cab', 'Mystery', { quantity: null }));
  const rs = inventoryRows(buildIndex(d), NOW);
  assert.equal(ids(sortRows(rs, 'qty', 'asc')).at(-1), 'i6');
  assert.equal(ids(sortRows(rs, 'qty', 'desc')).at(-1), 'i6');
});

test('CSV export of the filtered rows includes supplier and catalogue number, so low stock is a reorder list', () => {
  assert.deepEqual(COLUMNS, ['name', 'qty', 'unit', 'location', 'expiry', 'hazards', 'owner', 'supplier', 'catalog_no', 'cas', 'lot']);
  const csv = toCsv(filterRows(rows(), { low: true }));
  const lines = csv.trimEnd().split('\n');
  assert.equal(lines[0], COLUMNS.join(','));
  assert.equal(lines.length, 3);
  const ethanol = lines.find((l) => l.startsWith('Ethanol'));
  assert.ok(ethanol.includes('Merck') && ethanol.includes('E9'), ethanol);
  assert.ok(ethanol.includes('Main › Ground › Cold room › Fridge'), 'location is the path without the item itself');
  assert.equal(toCsv([]), `${COLUMNS.join(',')}\n`);
});
