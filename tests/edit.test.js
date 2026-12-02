import test from 'node:test';
import assert from 'node:assert/strict';
import { addContent, updateContent, updateEquipment, softDelete, startRun, finishRun } from '../src/model/edit.js';

const NOW = '2026-12-02T10:00:00.000Z';
const LATER = '2026-12-02T10:30:00.000Z';
const eq = () => ({
  id: 'e1', room_id: 'r1', kind: 'microwave', name: 'Micro', notes: '', owner: '', temp_c: null,
  status: 'idle', running_label: '', run_user: '', run_start: '', run_end: '', updated_at: '', updated_by: '', deleted: false,
});
const item = () => ({
  id: 'c1', equipment_id: 'e1', parent_id: '', type: 'item', label: 'Acetone', notes: '', owner: '', position: 1,
  quantity: 2, unit: 'L', updated_at: '2026-12-01T00:00:00.000Z', updated_by: 'x', deleted: false,
});
const spec = (o = {}) => ({ equipment_id: 'e1', parent_id: '', type: 'rack', label: 'Rack 1', ...o });

test('addContent makes a full row with an id, stamps and the next position among its siblings', () => {
  const first = addContent({ contents: [] }, spec(), 'a@b', NOW);
  assert.match(first.id, /^[0-9a-z]{8}$/);
  assert.deepEqual(
    [first.equipment_id, first.parent_id, first.type, first.label, first.position, first.updated_at, first.updated_by, first.deleted],
    ['e1', '', 'rack', 'Rack 1', 1, NOW, 'a@b', false],
  );
  assert.equal(first.quantity, null);
  const second = addContent({ contents: [first] }, spec({ label: 'Rack 2' }), 'a@b', NOW);
  assert.equal(second.position, 2);
  const nested = addContent({ contents: [first] }, spec({ parent_id: first.id, type: 'drawer', label: 'Drawer 1' }), 'a@b', NOW);
  assert.equal(nested.position, 1);
});

test('boxes and items record who kept them; racks and drawers do not', () => {
  const kept = (type, extra) => addContent({ contents: [] }, spec({ type, label: 'Thing', ...extra }), 'priya@lab', NOW).owner;
  assert.equal(kept('box'), 'priya@lab');
  assert.equal(kept('item'), 'priya@lab');
  assert.equal(kept('rack'), '');
  assert.equal(kept('drawer'), '');
  assert.equal(kept('item', { owner: 'sam@lab' }), 'sam@lab'); // keeping something on someone else's behalf
});

test('addContent ignores deleted siblings when numbering', () => {
  const live = addContent({ contents: [] }, spec(), 'a@b', NOW);
  const gone = { ...addContent({ contents: [live] }, spec({ label: 'Old' }), 'a@b', NOW), position: 9, deleted: true };
  assert.equal(addContent({ contents: [live, gone] }, spec({ label: 'New' }), 'a@b', NOW).position, 2);
});

test('addContent refuses bad input', () => {
  const it = item();
  assert.throws(() => addContent({ contents: [it] }, spec({ parent_id: 'c1', type: 'box' }), 'a@b', NOW), /item/i);
  assert.throws(() => addContent({ contents: [] }, spec({ parent_id: 'missing' }), 'a@b', NOW), /parent/i);
  assert.throws(() => addContent({ contents: [] }, spec({ type: 'banana' }), 'a@b', NOW), /type/i);
  assert.throws(() => addContent({ contents: [] }, spec({ label: '   ' }), 'a@b', NOW), /label/i);
  const deleted = { ...item(), type: 'box', deleted: true };
  assert.throws(() => addContent({ contents: [deleted] }, spec({ parent_id: 'c1', type: 'item' }), 'a@b', NOW), /parent/i);
});

test('updateContent changes only the patched allowed fields and stamps the edit', () => {
  const next = updateContent(item(), { owner: 'Priya', id: 'HACK', deleted: true, parent_id: 'x' }, 'a@b', NOW);
  assert.equal(next.owner, 'Priya');
  assert.equal(next.id, 'c1');
  assert.equal(next.deleted, false);
  assert.equal(next.parent_id, '');
  assert.deepEqual([next.updated_at, next.updated_by], [NOW, 'a@b']);
  assert.equal(next.label, 'Acetone');
});

test('updateContent reads quantity as a non-negative number, blank as none', () => {
  assert.equal(updateContent(item(), { quantity: '2.5' }, 'a@b', NOW).quantity, 2.5);
  assert.equal(updateContent(item(), { quantity: '' }, 'a@b', NOW).quantity, null);
  assert.equal(updateContent(item(), { quantity: null }, 'a@b', NOW).quantity, null);
  assert.equal(updateContent(item(), { quantity: 0 }, 'a@b', NOW).quantity, 0);
  assert.throws(() => updateContent(item(), { quantity: 'abc' }, 'a@b', NOW), TypeError);
  assert.throws(() => updateContent(item(), { quantity: -1 }, 'a@b', NOW), RangeError);
  assert.equal(updateContent(item(), { unit: 'mL' }, 'a@b', NOW).unit, 'mL');
});

test('updateContent accepts every inventory column', () => {
  const next = updateContent(item(), {
    cas: '67-64-1', concentration: '99 %', lot: 'L1', supplier: 'Sigma', catalog_no: 'A1', category: 'chemical', state: 'liquid',
    min_qty: '0.5', slot: 'B2', grid: '10x10', sds_url: 'https://example.org/sds', received: '2026-01-02', expiry: '2026-12-31',
  }, 'a@b', NOW);
  assert.deepEqual(
    [next.cas, next.concentration, next.lot, next.supplier, next.catalog_no, next.category, next.state, next.min_qty, next.slot, next.grid, next.sds_url, next.received, next.expiry],
    ['67-64-1', '99 %', 'L1', 'Sigma', 'A1', 'chemical', 'liquid', 0.5, 'B2', '10x10', 'https://example.org/sds', '2026-01-02', '2026-12-31'],
  );
  assert.equal(updateContent(item(), { min_qty: null, expiry: '', category: '' }, 'a@b', NOW).min_qty, null);
});

test('updateContent refuses values the sheet and the app cannot read back', () => {
  const bad = (patch, type) => assert.throws(() => updateContent(item(), patch, 'a@b', NOW), type, JSON.stringify(patch));
  bad({ expiry: '12/31/2026' }, RangeError);
  bad({ received: '2026-13-45' }, RangeError);
  bad({ category: 'banana' }, RangeError);
  bad({ state: 'plasma' }, RangeError);
  bad({ slot: '22' }, RangeError);
  bad({ grid: 'big' }, RangeError);
  bad({ min_qty: -1 }, RangeError);
  bad({ min_qty: 'abc' }, TypeError);
});

test('hazard text is normalised, de-duplicated, and unknown tags are refused', () => {
  assert.equal(updateContent(item(), { hazard: 'Flammable; toxic ,flammable' }, 'a@b', NOW).hazard, 'flammable,toxic');
  assert.equal(updateContent(item(), { hazard: '' }, 'a@b', NOW).hazard, '');
  assert.throws(() => updateContent(item(), { hazard: 'sparkly' }, 'a@b', NOW), RangeError);
});

test('updateEquipment edits name, notes, owner and temperature only', () => {
  const next = updateEquipment(eq(), { name: 'Big micro', temp_c: '-20', kind: 'hack', status: 'running' }, 'a@b', NOW);
  assert.deepEqual([next.name, next.temp_c, next.kind, next.status], ['Big micro', -20, 'microwave', 'idle']);
  assert.equal(updateEquipment(eq(), { temp_c: '' }, 'a@b', NOW).temp_c, null);
  assert.throws(() => updateEquipment(eq(), { temp_c: 'warm' }, 'a@b', NOW), TypeError);
  assert.equal(next.updated_by, 'a@b');
});

test('softDelete marks the row deleted and keeps everything else', () => {
  const next = softDelete(item(), 'a@b', NOW);
  assert.equal(next.deleted, true);
  assert.deepEqual([next.label, next.quantity, next.unit, next.updated_at, next.updated_by], ['Acetone', 2, 'L', NOW, 'a@b']);
});

test('startRun sets the run fields; the end must be a real time after now', () => {
  const run = startRun(eq(), { label: 'Soup', runUser: 'priya@lab', endIso: LATER }, 'a@b', NOW);
  assert.deepEqual(
    [run.status, run.running_label, run.run_user, run.run_start, run.run_end, run.updated_by],
    ['running', 'Soup', 'priya@lab', NOW, LATER, 'a@b'],
  );
  assert.throws(() => startRun(eq(), { label: 'x', runUser: 'a', endIso: '2026-12-02T09:00:00.000Z' }, 'a@b', NOW), /end/i);
  assert.throws(() => startRun(eq(), { label: 'x', runUser: 'a', endIso: 'garbage' }, 'a@b', NOW), /end/i);
  assert.throws(() => startRun(eq(), { label: 'x', runUser: 'a', endIso: '' }, 'a@b', NOW), /end/i);
});

test('finishRun returns the machine to idle and clears the run fields', () => {
  const run = startRun(eq(), { label: 'Soup', runUser: 'priya@lab', endIso: LATER }, 'a@b', NOW);
  const done = finishRun(run, 'a@b', LATER);
  assert.deepEqual(
    [done.status, done.running_label, done.run_user, done.run_start, done.run_end],
    ['idle', '', '', '', ''],
  );
  assert.equal(done.name, 'Micro');
});
