import test from 'node:test';
import assert from 'node:assert/strict';
import { blankRow } from '../src/model/schema.js';
import { buildIndex } from '../src/model/store.js';
import { contentsTree, itemFlags, quantityText } from '../src/model/contentsview.js';

const row = (tab, o) => ({ ...blankRow(tab), ...o });
const content = (id, type, label, parent_id, position, extra = {}) => row('contents', { id, equipment_id: 'e1', type, label, parent_id, position, ...extra });
const NOW = Date.parse('2026-12-02T10:00:00Z');

function lab(contents) {
  return buildIndex({
    buildings: [row('buildings', { id: 'b', name: 'Main' })],
    floors: [row('floors', { id: 'f', building_id: 'b', name: 'Ground' })],
    rooms: [row('rooms', { id: 'r', floor_id: 'f', name: 'Lab', w: 6, d: 4 })],
    equipment: [row('equipment', { id: 'e1', room_id: 'r', kind: 'fridge_4c', name: 'Fridge' }), row('equipment', { id: 'e2', room_id: 'r', kind: 'fridge_4c', name: 'Other' })],
    contents, log: [], meta: [],
  });
}

test('contentsTree lists everything in the equipment as nested groups with item counts', () => {
  const ix = lab([
    content('rack', 'rack', 'Rack 1', '', 1),
    content('drawer', 'drawer', 'Drawer 2', 'rack', 1), // older data: still shown
    content('box', 'box', 'Box 1', 'drawer', 1),
    content('acetone', 'item', 'acetone', 'box', 1, { quantity: 1 }),
    content('tris', 'item', 'Tris', 'rack', 2, { quantity: 0 }),
    content('loose', 'item', 'Loose vial', '', 2),
    content('gone', 'item', 'Deleted', 'rack', 3, { deleted: true }),
    row('contents', { id: 'else', equipment_id: 'e2', type: 'item', label: 'Elsewhere', position: 1 }),
  ]);
  const tree = contentsTree(ix, 'e1');
  assert.deepEqual(tree.map((n) => [n.row.label, n.isItem, n.items]), [['Rack 1', false, 2], ['Loose vial', true, 1]]);
  const rack = tree[0];
  assert.deepEqual(rack.kids.map((n) => [n.row.label, n.items]), [['Drawer 2', 1], ['Tris', 1]]);
  assert.deepEqual(rack.kids[0].kids[0].kids.map((n) => n.row.label), ['acetone']);
  assert.equal(JSON.stringify(tree).includes('Deleted'), false);
  assert.equal(JSON.stringify(tree).includes('Elsewhere'), false);
});

test('an empty rack counts no items, and equipment with nothing in it gives an empty list', () => {
  const ix = lab([content('rack', 'rack', 'Rack 1', '', 1)]);
  assert.deepEqual(contentsTree(ix, 'e1').map((n) => n.items), [0]);
  assert.deepEqual(contentsTree(lab([]), 'e1'), []);
  assert.deepEqual(contentsTree(ix, 'missing'), []);
});

test('rows that point at each other in a loop cannot hang the list', () => {
  const ix = lab([content('a', 'rack', 'A', 'b', 1), content('b', 'rack', 'B', 'a', 1), content('ok', 'item', 'Fine', '', 1)]);
  assert.deepEqual(contentsTree(ix, 'e1').map((n) => n.row.label), ['Fine']);
});

test('itemFlags says in words what is wrong with an item', () => {
  const flags = (o) => itemFlags(o, NOW).map((f) => `${f.level}:${f.text}`);
  assert.deepEqual(flags({ quantity: 5 }), []);
  assert.deepEqual(flags({ quantity: null }), []);
  assert.deepEqual(flags({ quantity: 0 }), ['bad:out of stock']);
  assert.deepEqual(flags({ quantity: 1, min_qty: 2 }), ['warn:low']);
  assert.deepEqual(flags({ quantity: 5, expiry: '2020-01-01' }), ['bad:expired']);
  assert.deepEqual(flags({ quantity: 5, expiry: '2026-12-02' }), ['warn:expires soon']);
  assert.deepEqual(flags({ quantity: 0, expiry: '2020-01-01' }), ['bad:out of stock', 'bad:expired']);
  assert.deepEqual(flags({ quantity: 5, expiry: 'not a date' }), []);
});

test('quantityText shows amount and unit, or nothing when there is no amount', () => {
  assert.equal(quantityText({ quantity: 2.5, unit: 'mL' }), '2.5 mL');
  assert.equal(quantityText({ quantity: 1, unit: '' }), '1');
  assert.equal(quantityText({ quantity: null, unit: 'mL' }), '');
});
