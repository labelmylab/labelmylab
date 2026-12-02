import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex } from '../src/model/store.js';
import { storageUnits, storageSummary, runLogRow, equipmentNow, usageSummary, activityFeed } from '../src/model/usage.js';

const NOW = Date.parse('2026-12-02T10:00:00Z');
const row = (o) => ({ deleted: false, name: '', label: '', notes: '', owner: '', position: null, quantity: null, min_qty: null, unit: '', expiry: '', hazard: '', cas: '', updated_at: '', updated_by: '', ...o });
const content = (id, equipment_id, type, label, extra = {}) => row({ id, equipment_id, parent_id: '', type, label, position: 1, ...extra });
const logRow = (id, content_id, action, by, at, delta, extra = {}) => row({ id, content_id, action, delta, unit: action.startsWith('run') ? 'min' : 'L', qty_after: null, updated_by: by, updated_at: at, ...extra });

function lab(extra = {}) {
  return {
    buildings: [row({ id: 'b', name: 'Main', position: 1 })],
    floors: [row({ id: 'f', building_id: 'b', name: 'Ground', level: 0 })],
    rooms: [row({ id: 'rA', floor_id: 'f', name: 'Cold room', position: 1 }), row({ id: 'rB', floor_id: 'f', name: 'Prep', position: 2 })],
    equipment: [
      row({ id: 'fridge', room_id: 'rA', kind: 'fridge_4', name: 'Fridge' }),
      row({ id: 'cab', room_id: 'rB', kind: 'flammables_cabinet', name: 'Flammables cabinet' }),
      row({ id: 'm1', room_id: 'rB', kind: 'microwave', name: 'Microwave' }),
      row({ id: 'c1', room_id: 'rB', kind: 'centrifuge_benchtop', name: 'Centrifuge' }),
      row({ id: 'pcr', room_id: 'rB', kind: 'thermocycler', name: 'Thermocycler' }),
    ],
    contents: [
      content('R', 'fridge', 'rack', 'Rack 1'),
      content('D', 'fridge', 'drawer', 'Drawer 1', { parent_id: 'R' }),
      content('B1', 'fridge', 'box', 'Box 1', { parent_id: 'D', owner: 'priya@lab', updated_at: '2026-11-20T09:00:00.000Z', updated_by: 'priya@lab' }),
      content('i1', 'fridge', 'item', 'Old', { parent_id: 'B1', owner: 'priya@lab', quantity: 5, unit: 'g', expiry: '2026-11-01', updated_at: '2026-11-21T09:00:00.000Z', updated_by: 'priya@lab' }),
      content('i2', 'fridge', 'item', 'Soon', { parent_id: 'B1', owner: 'sam@lab', quantity: 5, unit: 'g', expiry: '2026-12-10', updated_at: '2026-11-22T09:00:00.000Z', updated_by: 'sam@lab' }),
      content('i3', 'fridge', 'item', 'Low', { parent_id: 'B1', owner: 'priya@lab', quantity: 1, min_qty: 5, unit: 'g', updated_at: '2026-12-02T09:00:00.000Z', updated_by: 'sam@lab' }),
      content('i4', 'fridge', 'item', 'Out', { parent_id: 'B1', owner: 'priya@lab', quantity: 0, min_qty: 5, unit: 'g', updated_at: '2026-11-23T09:00:00.000Z', updated_by: 'priya@lab' }),
      content('i5', 'fridge', 'item', 'Ether', { parent_id: 'B1', owner: 'sam@lab', quantity: 9, unit: 'L', hazard: 'flammable', updated_at: '2026-11-24T09:00:00.000Z', updated_by: 'sam@lab' }),
      content('gone', 'fridge', 'item', 'Deleted and expired', { parent_id: 'B1', expiry: '2020-01-01', deleted: true }),
    ],
    log: [],
    meta: [],
    ...extra,
  };
}

test('storageUnits lists only equipment that stores things, with counts, keepers, alerts and last change', () => {
  const units = storageUnits(buildIndex(lab()), NOW);
  assert.deepEqual(units.map((u) => u.name), ['Fridge', 'Flammables cabinet'], 'problems first, devices never');
  const fridge = units[0];
  assert.deepEqual(fridge.ref, { kind: 'equipment', id: 'fridge' });
  assert.equal(fridge.path, 'Main › Ground › Cold room');
  assert.equal(fridge.tempC, 4);
  assert.deepEqual([fridge.boxes, fridge.items], [1, 5]);
  assert.deepEqual(fridge.keepers, [{ owner: 'priya@lab', count: 3 }, { owner: 'sam@lab', count: 2 }]);
  assert.deepEqual(fridge.alerts, { expired: 1, soon: 1, low: 1, out: 1, warnings: 1 });
  assert.deepEqual(fridge.lastChange, { by: 'sam@lab', at: '2026-12-02T09:00:00.000Z' });
  const cabinet = units[1];
  assert.deepEqual([cabinet.boxes, cabinet.items, cabinet.keepers, cabinet.lastChange], [0, 0, [], null]);
  assert.deepEqual(cabinet.alerts, { expired: 0, soon: 0, low: 0, out: 0, warnings: 0 });
});

test('a temperature set on the row beats the catalog one, and a box with no items counts as kept', () => {
  const d = lab();
  d.equipment[0].temp_c = 3;
  d.contents.push(content('B2', 'cab', 'box', 'Empty box', { owner: 'alex@lab' }));
  const units = storageUnits(buildIndex(d), NOW);
  assert.equal(units.find((u) => u.name === 'Fridge').tempC, 3);
  assert.deepEqual(units.find((u) => u.name === 'Flammables cabinet').keepers, [{ owner: 'alex@lab', count: 1 }]);
});

test('storage that holds contents but is not in the catalog still appears once it has something in it', () => {
  const d = lab();
  d.equipment.push(row({ id: 'odd', room_id: 'rA', kind: 'custom', name: 'My shelf' }), row({ id: 'plain', room_id: 'rA', kind: 'custom', name: 'My box' }));
  d.contents.push(content('s1', 'odd', 'item', 'Thing', { owner: 'sam@lab' }));
  const names = storageUnits(buildIndex(d), NOW).map((u) => u.name);
  assert.ok(names.includes('My shelf'));
  assert.ok(!names.includes('My box'), 'a custom piece of equipment with nothing in it is not a storage unit');
});

test('storageSummary adds the units up', () => {
  const s = storageSummary(storageUnits(buildIndex(lab()), NOW));
  assert.deepEqual(s, { units: 2, items: 5, expired: 1, soon: 1, low: 1, out: 1, warnings: 1 });
  assert.deepEqual(storageSummary([]), { units: 0, items: 0, expired: 0, soon: 0, low: 0, out: 0, warnings: 0 });
});

test('runLogRow records planned minutes at the start and actual minutes at the end', () => {
  const eq = { id: 'm1', running_label: 'Soup', run_start: '2026-12-02T09:00:00.000Z', run_end: '2026-12-02T10:30:00.000Z' };
  const start = runLogRow(eq, 'run_start', 'priya@lab', '2026-12-02T09:00:00.000Z');
  assert.deepEqual([start.action, start.content_id, start.unit, start.delta, start.note, start.updated_by, start.deleted], ['run_start', 'm1', 'min', 90, 'Soup', 'priya@lab', false]);
  assert.match(start.id, /^[0-9a-z]{8}$/);
  const end = runLogRow(eq, 'run_end', 'priya@lab', '2026-12-02T10:00:00.000Z');
  assert.deepEqual([end.action, end.delta, end.updated_at], ['run_end', 60, '2026-12-02T10:00:00.000Z']);
  assert.equal(runLogRow({ ...eq, run_end: 'garbage' }, 'run_start', 'a', NOW).delta, 0);
  assert.equal(runLogRow({ ...eq, run_start: '' }, 'run_end', 'a', '2026-12-02T10:00:00.000Z').delta, 0);
  assert.throws(() => runLogRow(eq, 'melt', 'a', NOW), RangeError);
});

test('equipmentNow: devices only, running first by soonest finish, then done, then idle with last use', () => {
  const d = lab();
  const set = (id, patch) => Object.assign(d.equipment.find((e) => e.id === id), patch);
  set('m1', { status: 'running', running_label: 'Soup', run_user: 'priya@lab', run_start: '2026-12-02T09:30:00.000Z', run_end: '2026-12-02T10:30:00.000Z' });
  set('c1', { status: 'running', running_label: 'Spin', run_user: 'sam@lab', run_start: '2026-12-02T09:00:00.000Z', run_end: '2026-12-02T10:10:00.000Z' });
  d.equipment.push(row({ id: 'old', room_id: 'rB', kind: 'sequencer', name: 'Sequencer', status: 'running', running_label: 'Library', run_user: 'alex@lab', run_start: '2026-12-02T06:00:00.000Z', run_end: '2026-12-02T08:00:00.000Z' }));
  d.log = [
    logRow('l1', 'pcr', 'run_start', 'sam@lab', '2026-11-30T09:00:00.000Z', 40),
    logRow('l2', 'pcr', 'run_start', 'priya@lab', '2026-12-01T09:00:00.000Z', 40),
    logRow('l3', 'pcr', 'take', 'x', '2026-12-02T09:00:00.000Z', -1),
  ];
  const now = equipmentNow(d, buildIndex(d), NOW);
  assert.deepEqual(now.map((e) => [e.name, e.state]), [['Centrifuge', 'running'], ['Microwave', 'running'], ['Sequencer', 'done'], ['Thermocycler', 'idle']]);
  assert.deepEqual([now[0].label, now[0].user, now[0].remainingMs], ['Spin', 'sam@lab', 600_000]);
  assert.equal(now[0].path, 'Main › Ground › Prep');
  assert.deepEqual(now[3].lastUsed, { by: 'priya@lab', at: '2026-12-01T09:00:00.000Z' });
  assert.equal(equipmentNow(lab(), buildIndex(lab()), NOW).find((e) => e.name === 'Microwave').lastUsed, null);
  assert.ok(!now.some((e) => e.name === 'Fridge'), 'storage never appears');
});

function usageData() {
  const d = lab();
  d.log = [
    logRow('a1', 'm1', 'run_start', 'priya@lab', '2026-12-01T09:00:00.000Z', 60),
    logRow('a2', 'm1', 'run_end', 'priya@lab', '2026-12-01T09:45:00.000Z', 45),
    logRow('b1', 'c1', 'run_start', 'sam@lab', '2026-12-02T08:00:00.000Z', 120), // planned to end 10:00, never marked collected
    logRow('c1', 'm1', 'run_start', 'priya@lab', '2026-12-02T09:30:00.000Z', 60), // still running: 30 minutes so far
    logRow('d1', 'm1', 'run_start', 'sam@lab', '2026-11-10T09:00:00.000Z', 30),
    logRow('d2', 'm1', 'run_end', 'sam@lab', '2026-11-10T09:30:00.000Z', 30),
    logRow('t1', 'i1', 'take', 'priya@lab', '2026-12-01T12:00:00.000Z', -1),
    logRow('t2', 'i1', 'take', 'sam@lab', '2026-12-02T08:30:00.000Z', -2),
    logRow('t3', 'i1', 'take', 'priya@lab', '2026-11-10T08:30:00.000Z', -1), // inside 30 days, outside 7
    logRow('x1', 'm1', 'run_start', 'ghost@lab', '2026-12-01T10:00:00.000Z', 99, { deleted: true }),
  ];
  return d;
}

test('usageSummary for the last 7 days: actual, planned and so-far minutes; people and equipment ranked', () => {
  const d = usageData();
  const s = usageSummary(d, buildIndex(d), NOW, 7);
  assert.deepEqual([s.runs, s.minutes], [3, 195]);
  assert.deepEqual(s.people, [
    { user: 'sam@lab', runs: 1, minutes: 120, takes: 1 },
    { user: 'priya@lab', runs: 2, minutes: 75, takes: 1 },
  ]);
  assert.deepEqual(s.equipment.map((e) => [e.name, e.runs, e.minutes]), [['Centrifuge', 1, 120], ['Microwave', 2, 75]]);
});

test('a longer window includes older runs, and empty data gives zeros', () => {
  const d = usageData();
  const s = usageSummary(d, buildIndex(d), NOW, 30);
  assert.deepEqual([s.runs, s.minutes], [4, 225]);
  assert.equal(s.people.find((p) => p.user === 'sam@lab').runs, 2);
  assert.equal(s.people.find((p) => p.user === 'priya@lab').takes, 2, 'the take from 10 November is inside the 30-day window');
  assert.deepEqual(usageSummary({}, buildIndex(lab()), NOW, 7), { runs: 0, minutes: 0, people: [], equipment: [] });
});

test('activityFeed merges runs and stock changes, newest first, in plain words', () => {
  const d = usageData();
  d.log.push(logRow('z1', 'gone1', 'take', 'sam@lab', '2026-12-02T09:50:00.000Z', -1, { unit: 'g' }));
  const feed = activityFeed(d, buildIndex(d), 50);
  assert.equal(feed[0].text, 'sam@lab took 1 g of gone1', 'a deleted item falls back to its id');
  assert.ok(feed.some((f) => f.text === 'priya@lab started on Microwave (60 min)' || f.text === 'priya@lab started a run on Microwave (60 min)'));
  assert.deepEqual(feed.map((f) => f.at), [...feed.map((f) => f.at)].sort().reverse());
  assert.equal(feed.some((f) => f.text.includes('ghost@lab')), false, 'deleted log rows are ignored');
  assert.equal(activityFeed(d, buildIndex(d), 3).length, 3);
  const withNote = { ...d, log: [logRow('n1', 'm1', 'run_start', 'priya@lab', '2026-12-02T09:00:00.000Z', 90, { note: 'Soup' }), logRow('n2', 'm1', 'run_end', 'priya@lab', '2026-12-02T09:50:00.000Z', 50, { note: 'Soup' }), logRow('n3', 'i1', 'take', 'sam@lab', '2026-12-02T09:55:00.000Z', -0.5, { unit: 'L' })] };
  const texts = activityFeed(withNote, buildIndex(withNote), 10).map((f) => f.text);
  assert.deepEqual(texts, ['sam@lab took 0.5 L of Old', 'priya@lab collected Soup from Microwave after 50 min', 'priya@lab started Soup on Microwave (90 min)']);
  assert.deepEqual(activityFeed(withNote, buildIndex(withNote), 10)[0].ref, { kind: 'content', id: 'i1' });
});
