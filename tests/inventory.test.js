import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../src/model/store.js';
import { CATALOG } from '../src/catalog/catalog.js';
import {
  HAZARDS, FLAMMABLE_RATED, toBase, bestUnit, formatQty, stockStatus, expiryStatus, applyChange, parseHazards, totals,
  storageWarnings, attention, parseItems, itemsToCsv, labelText, historyOf,
} from '../src/model/inventory.js';

const NOW = Date.parse('2026-12-02T10:00:00Z');
const NOW_ISO = '2026-12-02T10:00:00.000Z';
const row = (o) => ({ deleted: false, name: '', label: '', notes: '', owner: '', position: null, quantity: null, min_qty: null, unit: '', expiry: '', hazard: '', cas: '', ...o });

test('the hazard tags and flammable-rated kinds are exactly the design lists', () => {
  assert.deepEqual(HAZARDS, ['flammable', 'oxidizer', 'acid', 'base', 'toxic', 'corrosive', 'irritant', 'health', 'environmental', 'explosive', 'compressed_gas', 'water_reactive', 'cryogenic', 'biohazard', 'radioactive']);
  for (const slug of FLAMMABLE_RATED) assert.ok(CATALOG[slug], `${slug} must be a catalog kind`);
});

test('units convert within mass and volume; anything else is a count word', () => {
  assert.deepEqual([toBase(500, 'mL').dim, toBase(500, 'mL').value], ['volume', 0.5]);
  assert.deepEqual([toBase(3, 'kg').dim, toBase(3, 'kg').value], ['mass', 3000]);
  assert.deepEqual([toBase(250, 'µg').dim, toBase(250, 'ug').dim, toBase(2, 'l').value, toBase(2, 'ul').value], ['mass', 'mass', 2, 0.000002]);
  assert.deepEqual(toBase(5, 'vials'), { dim: 'count', value: 5, unit: 'vials' });
  assert.deepEqual(toBase(5, ''), { dim: 'count', value: 5, unit: '' });
});

test('bestUnit picks the largest unit that keeps the number at 1 or more', () => {
  assert.deepEqual(bestUnit(0.0005, 'volume'), { quantity: 500, unit: 'µL' });
  assert.deepEqual(bestUnit(2.5, 'volume'), { quantity: 2.5, unit: 'L' });
  assert.deepEqual(bestUnit(1500, 'mass'), { quantity: 1.5, unit: 'kg' });
  assert.deepEqual(bestUnit(0.25, 'mass'), { quantity: 250, unit: 'mg' });
  assert.deepEqual(bestUnit(0, 'mass'), { quantity: 0, unit: 'g' });
});

test('formatQty shows a number with its unit, or a dash when nothing is recorded', () => {
  assert.equal(formatQty(2.5, 'L'), '2.5 L');
  assert.equal(formatQty(12, 'vials'), '12 vials');
  assert.equal(formatQty(3, ''), '3');
  assert.equal(formatQty(null, 'g'), '—');
  assert.equal(formatQty(undefined, 'g'), '—');
});

test('stock is out at zero and low at or below the threshold', () => {
  assert.equal(stockStatus({ quantity: 0, min_qty: 5 }), 'out');
  assert.equal(stockStatus({ quantity: 3, min_qty: 5 }), 'low');
  assert.equal(stockStatus({ quantity: 5, min_qty: 5 }), 'low');
  assert.equal(stockStatus({ quantity: 6, min_qty: 5 }), 'ok');
  assert.equal(stockStatus({ quantity: 6, min_qty: null }), 'ok');
  assert.equal(stockStatus({ quantity: 0, min_qty: null }), 'out');
  assert.equal(stockStatus({ quantity: null }), 'none');
});

test('expiry: past is expired, within 30 days is soon, today still counts as in date', () => {
  assert.equal(expiryStatus({ expiry: '2026-12-01' }, NOW), 'expired');
  assert.equal(expiryStatus({ expiry: '2026-12-02' }, NOW), 'soon');
  assert.equal(expiryStatus({ expiry: '2026-12-31' }, NOW), 'soon');
  assert.equal(expiryStatus({ expiry: '2027-01-02' }, NOW), 'ok');
  assert.equal(expiryStatus({ expiry: '' }, NOW), 'none');
  assert.equal(expiryStatus({ expiry: 'garbage' }, NOW), 'none');
  assert.equal(expiryStatus({ expiry: '2026-13-45' }, NOW), 'none');
});

test('take, add and set change the quantity and write a history row', () => {
  const item = row({ id: 'c1', quantity: 2, unit: 'L' });
  const took = applyChange(item, { action: 'take', amount: 0.5, note: 'gel' }, 'a@b', NOW_ISO);
  assert.equal(took.item.quantity, 1.5);
  assert.deepEqual(
    [took.log.action, took.log.delta, took.log.unit, took.log.qty_after, took.log.note, took.log.content_id, took.log.updated_by, took.log.updated_at, took.log.deleted],
    ['take', -0.5, 'L', 1.5, 'gel', 'c1', 'a@b', NOW_ISO, false],
  );
  assert.match(took.log.id, /^[0-9a-z]{8}$/);
  assert.deepEqual([took.item.updated_by, took.item.updated_at], ['a@b', NOW_ISO]);
  assert.equal(applyChange(item, { action: 'add', amount: 1 }, 'a@b', NOW_ISO).item.quantity, 3);
  const set = applyChange(item, { action: 'set', amount: 10 }, 'a@b', NOW_ISO);
  assert.deepEqual([set.item.quantity, set.log.delta], [10, 8]);
});

test('quantity changes never go negative, never drift, and refuse nonsense', () => {
  const item = row({ id: 'c1', quantity: 2, unit: 'L' });
  assert.throws(() => applyChange(item, { action: 'take', amount: 3 }, 'a@b', NOW_ISO), RangeError);
  assert.equal(applyChange(row({ id: 'c', quantity: 0.3 }), { action: 'take', amount: 0.1 }, 'a@b', NOW_ISO).item.quantity, 0.2);
  assert.equal(applyChange(row({ id: 'c', quantity: 0.1 }), { action: 'add', amount: 0.2 }, 'a@b', NOW_ISO).item.quantity, 0.3);
  assert.equal(applyChange(row({ id: 'c', quantity: null }), { action: 'add', amount: 4 }, 'a@b', NOW_ISO).item.quantity, 4);
  assert.throws(() => applyChange(row({ id: 'c', quantity: null }), { action: 'take', amount: 1 }, 'a@b', NOW_ISO), RangeError);
  for (const amount of [0, -1, NaN, Infinity, '2']) {
    assert.throws(() => applyChange(item, { action: 'take', amount }, 'a@b', NOW_ISO), RangeError, `take ${amount}`);
    assert.throws(() => applyChange(item, { action: 'add', amount }, 'a@b', NOW_ISO), RangeError, `add ${amount}`);
  }
  assert.throws(() => applyChange(item, { action: 'set', amount: -1 }, 'a@b', NOW_ISO), RangeError);
  assert.throws(() => applyChange(item, { action: 'melt', amount: 1 }, 'a@b', NOW_ISO), RangeError);
  assert.equal(applyChange(item, { action: 'take', amount: 2 }, 'a@b', NOW_ISO).item.quantity, 0, 'taking everything is fine');
});

test('parseHazards normalises text and reports unknown tags', () => {
  assert.deepEqual(parseHazards(' Flammable , TOXIC ;flammable'), { tags: ['flammable', 'toxic'], unknown: [] });
  assert.deepEqual(parseHazards('sparkly, acid'), { tags: ['acid'], unknown: ['sparkly'] });
  assert.deepEqual(parseHazards(''), { tags: [], unknown: [] });
  assert.deepEqual(parseHazards(undefined), { tags: [], unknown: [] });
});

// A lab with a flammable-rated cabinet and an ordinary fridge in room r1, and items in them.
function lab(contents, equipment = null) {
  return {
    buildings: [row({ id: 'b', name: 'Main', position: 1 })],
    floors: [row({ id: 'f', building_id: 'b', name: 'Ground', level: 0 })],
    rooms: [row({ id: 'rA', floor_id: 'f', name: 'Cold room', position: 1 }), row({ id: 'rB', floor_id: 'f', name: 'Prep', position: 2 })],
    equipment: equipment ?? [
      row({ id: 'fridge', room_id: 'rA', kind: 'fridge_4', name: 'Fridge' }),
      row({ id: 'cab', room_id: 'rB', kind: 'flammables_cabinet', name: 'Flammables cabinet' }),
    ],
    contents, meta: [], log: [],
  };
}
const item = (id, equipment_id, label, extra = {}) => row({ id, equipment_id, parent_id: '', type: 'item', label, position: 1, ...extra });

test('totals add the same chemical across places, converting units', () => {
  const ix = buildIndex(lab([
    item('i1', 'fridge', 'Acetone', { cas: '67-64-1', quantity: 2, unit: 'L' }),
    item('i2', 'cab', 'Acetone', { cas: '67-64-1', quantity: 500, unit: 'mL' }),
    item('i3', 'cab', 'Acetone-d6', { cas: '666-52-4', quantity: 5, unit: 'g' }),
  ]));
  const t = totals(ix, 'acetone');
  assert.deepEqual(t.map((x) => [x.name, x.cas, x.dim, x.total, x.unit, x.count, x.rooms]), [
    ['Acetone', '67-64-1', 'volume', 2.5, 'L', 2, 2],
    ['Acetone-d6', '666-52-4', 'mass', 5, 'g', 1, 1],
  ]);
});

test('totals keep different dimensions and count words apart, and tolerate missing quantities', () => {
  const ix = buildIndex(lab([
    item('i1', 'fridge', 'Salt', { cas: '7647-14-5', quantity: 500, unit: 'g' }),
    item('i2', 'fridge', 'Salt', { cas: '7647-14-5', quantity: 1, unit: 'L' }),
    item('i3', 'fridge', 'Tubes', { quantity: 5, unit: 'vials' }),
    item('i4', 'fridge', 'Tubes', { quantity: 3, unit: 'vials' }),
    item('i5', 'fridge', 'Tubes', { quantity: 9, unit: 'racks' }),
    item('i6', 'fridge', 'Tubes', { quantity: null, unit: 'vials' }),
  ]));
  const salt = totals(ix, 'salt');
  assert.deepEqual(salt.map((x) => [x.dim, x.total, x.unit]).sort(), [['mass', 500, 'g'], ['volume', 1, 'L']].sort());
  const tubes = totals(ix, 'tubes');
  assert.deepEqual(tubes.map((x) => [x.unit, x.total, x.count]).sort(), [['racks', 9, 1], ['vials', 8, 3]].sort());
});

test('storage warnings: flammable outside rated equipment, and incompatible hazards sharing equipment', () => {
  const inFridge = storageWarnings(buildIndex(lab([item('i1', 'fridge', 'Ether', { hazard: 'flammable' })])));
  assert.equal(inFridge.length, 1);
  assert.match(inFridge[0].message, /flammable/i);
  assert.deepEqual(inFridge[0].ref, { kind: 'content', id: 'i1' });
  assert.equal(inFridge[0].equipmentId, 'fridge');
  assert.deepEqual(storageWarnings(buildIndex(lab([item('i1', 'cab', 'Ether', { hazard: 'flammable' })]))), []);

  const acidBase = storageWarnings(buildIndex(lab([
    item('a', 'cab', 'HCl', { hazard: 'acid' }), item('b', 'cab', 'NaOH', { hazard: 'base' }),
  ])));
  assert.equal(acidBase.length, 1);
  assert.match(acidBase[0].message, /acid/i);
  assert.match(acidBase[0].message, /base/i);
  assert.deepEqual(acidBase[0].ref, { kind: 'equipment', id: 'cab' });

  const mixed = storageWarnings(buildIndex(lab([
    item('a', 'cab', 'Ether', { hazard: 'flammable' }), item('b', 'cab', 'Bleach', { hazard: 'oxidizer' }),
  ])));
  assert.equal(mixed.length, 1);
  assert.match(mixed[0].message, /flammable/i);
  assert.match(mixed[0].message, /oxidizer/i);
});

test('storage warnings read hazard text tolerantly and ignore deleted items', () => {
  const tolerant = storageWarnings(buildIndex(lab([item('i1', 'fridge', 'Ether', { hazard: ' Flammable , TOXIC ' })])));
  assert.equal(tolerant.length, 1);
  assert.deepEqual(storageWarnings(buildIndex(lab([item('i1', 'fridge', 'Ether', { hazard: 'flammable', deleted: true })]))), []);
  const nested = lab([
    row({ id: 'r', equipment_id: 'fridge', parent_id: '', type: 'rack', label: 'Rack', position: 1 }),
    row({ id: 'bx', equipment_id: 'fridge', parent_id: 'r', type: 'box', label: 'Box', position: 1 }),
    item('deep', 'fridge', 'Ether', { parent_id: 'bx', hazard: 'flammable' }),
  ]);
  assert.equal(storageWarnings(buildIndex(nested)).length, 1, 'items inside racks and boxes count');
});

test('attention lists each problem exactly once', () => {
  const ix = buildIndex(lab([
    item('exp', 'fridge', 'Old', { expiry: '2026-11-01', quantity: 5, unit: 'g' }),
    item('soon', 'fridge', 'Soon', { expiry: '2026-12-10', quantity: 5, unit: 'g' }),
    item('low', 'fridge', 'Low', { quantity: 1, min_qty: 5, unit: 'g' }),
    item('out', 'fridge', 'Out', { quantity: 0, min_qty: 5, unit: 'g' }),
    item('fire', 'fridge', 'Fire', { hazard: 'flammable', quantity: 9, unit: 'L' }),
    row({ id: 'lost', equipment_id: 'fridge', parent_id: 'gone', type: 'item', label: 'Lost', position: 1 }),
  ]), NOW);
  const a = attention(ix, NOW);
  const ids = (refs) => refs.map((r) => r.id);
  assert.deepEqual(ids(a.expired), ['exp']);
  assert.deepEqual(ids(a.soon), ['soon']);
  assert.deepEqual(ids(a.low), ['low']);
  assert.deepEqual(ids(a.out), ['out']);
  assert.deepEqual(a.warnings.map((w) => w.ref.id), ['fire']);
  assert.deepEqual(ids(a.orphans), ['lost']);
});

test('parseItems reads tab- or comma-separated rows with a header', () => {
  const tsv = parseItems('label\tquantity\tunit\tcas\nAcetone\t2\tL\t67-64-1\n');
  assert.deepEqual(tsv, { items: [{ type: 'item', label: 'Acetone', quantity: 2, unit: 'L', cas: '67-64-1' }], errors: [] });
  const csv = parseItems('label,quantity,unit\r\n"Sodium chloride, ACS",500,g\r\n\r\nWater,1,L\r\n');
  assert.deepEqual(csv.items.map((i) => [i.label, i.quantity, i.unit]), [['Sodium chloride, ACS', 500, 'g'], ['Water', 1, 'L']]);
  assert.deepEqual(parseItems('name,quantity\nTris,3').items.map((i) => i.label), ['Tris']);
  assert.deepEqual(parseItems('label,colour\nTris,blue').items, [{ type: 'item', label: 'Tris' }], 'unknown columns are ignored');
});

test('parseItems reports bad rows instead of dropping them silently', () => {
  const bad = parseItems('label\tquantity\nGood\t1\nBad\tabc\n\t5');
  assert.deepEqual(bad.items.map((i) => i.label), ['Good']);
  assert.equal(bad.errors.length, 2);
  assert.match(bad.errors[0], /row 3/);
  assert.match(bad.errors[0], /abc/);
  assert.match(bad.errors[1], /row 4/);
  assert.match(bad.errors[1], /label/i);
  assert.match(parseItems('label,expiry\nA,31/12/2026').errors[0], /expiry/i);
  assert.match(parseItems('label,hazard\nA,sparkly').errors[0], /sparkly/);
  const noHeader = parseItems('Acetone\t2\tL');
  assert.deepEqual(noHeader.items, []);
  assert.equal(noHeader.errors.length, 1);
  assert.deepEqual(parseItems(''), { items: [], errors: ['Paste rows with a header line that names the columns, such as: label, quantity, unit.'] });
});

test('parseItems normalises hazard text', () => {
  assert.equal(parseItems('label,hazard\nA,Flammable; Toxic').items[0].hazard, 'flammable,toxic');
  assert.equal(parseItems('label\thazard\nA\tflammable,toxic').items[0].hazard, 'flammable,toxic');
});

test('itemsToCsv quotes commas, quotes and newlines', () => {
  assert.equal(
    itemsToCsv([{ label: 'a,b', quantity: 1 }, { label: 'say "hi"', quantity: 2 }], ['label', 'quantity']),
    'label,quantity\n"a,b",1\n"say ""hi""",2\n',
  );
  assert.equal(itemsToCsv([{ label: 'two\nlines', quantity: null }], ['label', 'quantity']), 'label,quantity\n"two\nlines",\n');
  assert.equal(itemsToCsv([], ['label']), 'label\n');
});

test('labelText has what you need to read at the bench', () => {
  const ix = buildIndex(lab([
    row({ id: 'r', equipment_id: 'fridge', parent_id: '', type: 'rack', label: 'Rack 1', position: 1 }),
    item('i1', 'fridge', 'Acetone', { parent_id: 'r', cas: '67-64-1', concentration: '99.5 %', lot: 'L123', expiry: '2027-03-01', hazard: 'flammable,water_reactive', owner: 'priya@lab' }),
  ]));
  const text = labelText(ix, { kind: 'content', id: 'i1' }, NOW);
  for (const part of ['Acetone', '67-64-1', '99.5 %', 'L123', '2027-03-01', 'flammable, water reactive', 'priya@lab', 'Main › Ground › Cold room › Fridge › Rack 1']) {
    assert.ok(text.includes(part), `label is missing "${part}":\n${text}`);
  }
});

test('historyOf lists one item\'s live log rows, newest first', () => {
  const data = {
    log: [
      row({ id: 'l1', content_id: 'c1', updated_at: '2026-12-01T10:00:00.000Z' }),
      row({ id: 'l2', content_id: 'c1', updated_at: '2026-12-02T10:00:00.000Z' }),
      row({ id: 'l3', content_id: 'c2', updated_at: '2026-12-03T10:00:00.000Z' }),
      row({ id: 'l4', content_id: 'c1', updated_at: '2026-12-04T10:00:00.000Z', deleted: true }),
    ],
  };
  assert.deepEqual(historyOf(data, 'c1').map((l) => l.id), ['l2', 'l1']);
  assert.deepEqual(historyOf({}, 'c1'), []);
});
