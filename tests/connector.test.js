import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TABS } from '../src/model/schema.js';
import { fakeSpreadsheet } from '../src/dev/fakeSpreadsheet.js';
import { loadConnector } from '../src/dev/connectorHost.js';

const EDIT = 'editkey-aaaaaaaaaaaaaaaaaaaaaaaa';
const VIEW = 'viewkey-bbbbbbbbbbbbbbbbbbbbbbbb';
const TEMPLATE = readFileSync(new URL('../src/gateway/connector.gs', import.meta.url), 'utf8');
const render = () => TEMPLATE.replaceAll('__EDIT_KEY__', EDIT).replaceAll('__VIEW_KEY__', VIEW).replace('/*TABS*/{}', JSON.stringify(TABS));

/** A lab: a fake spreadsheet with the real script attached. `as(key)` posts requests with that key. */
function lab(initial = {}, opts = {}) {
  const fake = fakeSpreadsheet(initial, opts);
  const host = loadConnector(render(), opts.detached ? null : fake.ss, opts);
  const as = (key) => (body) => host.post({ key, ...body });
  return { fake, host, edit: as(EDIT), view: as(VIEW) };
}
const col = (tab, name) => TABS[tab].indexOf(name);
/** A contents row object with the given fields; the rest of the columns are left out. */
const item = (id, extra = {}) => ({ id, updated_at: '2026-12-02T10:00:00.000Z', ...extra });
const put = (l, tab, values, base = null) => l.edit({ action: 'upsert', tab, id: values[tab === 'meta' ? 'key' : 'id'], base, values });

test('GET says the connector is running (a way for the owner to check the deployment)', () => {
  assert.match(lab().host.get(), /LabelMyLab connector/);
});

test('a missing or wrong key is refused for every action, and nothing is written', () => {
  const l = lab();
  for (const key of [undefined, '', 'nope', VIEW + 'x', '__EDIT_KEY__']) {
    for (const action of ['load', 'init', 'upsert']) {
      assert.deepEqual(l.host.post({ key, action, tab: 'rooms', id: 'r1', base: null, values: { id: 'r1' } }), { ok: false, reason: 'auth' }, `${key} ${action}`);
    }
  }
  assert.equal(Object.keys(l.fake.dump()).length, 1); // still only Sheet1
});

test('bad requests: junk JSON, unknown action, a tab that is not part of the lab', () => {
  const l = lab();
  assert.equal(l.host.post('not json{').reason, 'bad request');
  assert.equal(l.host.post('null').reason, 'bad request');
  assert.equal(l.edit({ action: 'delete-everything' }).reason, 'bad request');
  assert.equal(l.edit({ action: 'upsert', tab: 'Sheet1', id: 'x', base: null, values: { id: 'x' } }).reason, 'bad request');
  assert.equal(l.edit({ action: 'upsert', tab: 'rooms', id: '', base: null, values: {} }).reason, 'bad request');
  assert.equal(l.edit({ action: 'upsert', tab: 'rooms', id: 'r1', base: null }).reason, 'bad request');
});

test('a script that is not attached to a sheet says so instead of failing', () => {
  const l = lab({}, { detached: true });
  const r = l.edit({ action: 'load' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'setup');
  assert.match(r.message, /Extensions/);
});

test('load on a fresh sheet: every tab is missing; editors also get the view key, viewers do not', () => {
  const l = lab();
  const r = l.edit({ action: 'load' });
  assert.equal(r.ok, true);
  assert.equal(r.role, 'edit');
  assert.equal(r.viewKey, VIEW);
  assert.deepEqual(Object.keys(r.tabs), Object.keys(TABS));
  assert.ok(Object.values(r.tabs).every((v) => v === null));
  const v = l.view({ action: 'load' });
  assert.equal(v.role, 'view');
  assert.equal('viewKey' in v, false);
});

test('init creates every tab with its header, is idempotent, and leaves data alone', () => {
  const l = lab();
  const first = l.edit({ action: 'init' });
  assert.deepEqual(first, { ok: true, created: Object.keys(TABS) });
  const dump = l.fake.dump();
  for (const tab of Object.keys(TABS)) assert.deepEqual(dump[tab][0], TABS[tab]);
  put(l, 'rooms', { id: 'r1', name: 'Lab', updated_at: 't1' });
  const again = l.edit({ action: 'init' });
  assert.deepEqual(again, { ok: true, created: [] });
  assert.equal(l.fake.dump().rooms.length, 2);
});

test('init writes the header into a tab that exists but is blank, and leaves other tabs alone', () => {
  const l = lab({ buildings: [], floors: [['id', 'name'], ['f1', 'Mine']] });
  const r = l.edit({ action: 'init' });
  assert.equal(r.created.includes('buildings'), false);
  const dump = l.fake.dump();
  assert.deepEqual(dump.buildings[0], TABS.buildings);
  assert.deepEqual(dump.floors, [['id', 'name'], ['f1', 'Mine']]);
});

test('init makes the whole tab plain text, so a value typed later by hand is not converted either', () => {
  const l = lab();
  l.edit({ action: 'init' });
  const sheet = l.fake.ss.getSheetByName('contents');
  sheet.getRange(40, 1).setValues([['00123456']]);
  assert.equal(sheet.getRange(40, 1).getValues()[0][0], '00123456');
});

test('upsert: insert appends, update rewrites only the given columns and keeps extra and reordered ones', () => {
  const l = lab({ contents: [['label', 'id', 'extra', 'updated_at', 'quantity'], ['Old', 'a1', 'keepme', 't1', '5']] });
  assert.equal(put(l, 'contents', { id: 'a1', label: 'New', updated_at: 't2' }, 't1').ok, true);
  assert.equal(put(l, 'contents', { id: 'b2', label: 'Second', quantity: 7, updated_at: 't3' }).ok, true);
  assert.deepEqual(l.fake.dump().contents, [
    ['label', 'id', 'extra', 'updated_at', 'quantity'],
    ['New', 'a1', 'keepme', 't2', '5'],
    ['Second', 'b2', '', 't3', '7'],
  ]);
});

test('values Sheets would convert (leading zeros, 1e5, dates, TRUE, formulas) are stored and read back as typed', () => {
  const l = lab();
  l.edit({ action: 'init' });
  const typed = { id: '00123456', label: '1e5', notes: '2026-12-02', owner: 'TRUE', cas: '=1+1', concentration: '0.1', updated_at: '2026-12-02T10:00:00.000Z' };
  assert.equal(put(l, 'contents', typed).ok, true);
  const row = l.edit({ action: 'load' }).tabs.contents[1];
  for (const [k, v] of Object.entries(typed)) assert.equal(row[col('contents', k)], v, k);
  for (const cell of l.fake.dump().contents[1]) {
    assert.equal(typeof cell, 'string');
    assert.notEqual(cell, '#FORMULA');
  }
});

test('conflict: a stale base is refused with the stored row and changes nothing', () => {
  const l = lab();
  l.edit({ action: 'init' });
  put(l, 'rooms', { id: 'r1', name: 'Mine', updated_at: 't1' });
  put(l, 'rooms', { id: 'r1', name: 'Theirs', updated_at: 't2' }, 't1');
  const r = put(l, 'rooms', { id: 'r1', name: 'Late', updated_at: 't3' }, 't1');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'conflict');
  assert.deepEqual(r.header, TABS.rooms);
  assert.equal(r.cells[col('rooms', 'name')], 'Theirs');
  assert.equal(l.fake.dump().rooms[1][col('rooms', 'name')], 'Theirs');
});

test('conflict: inserting an id that exists with other content, and updating a row that vanished', () => {
  const l = lab();
  l.edit({ action: 'init' });
  put(l, 'rooms', { id: 'r1', name: 'A', updated_at: 't1' });
  const dup = put(l, 'rooms', { id: 'r1', name: 'B', updated_at: 't9' });
  assert.equal(dup.reason, 'conflict');
  const gone = put(l, 'rooms', { id: 'zz', name: 'C', updated_at: 't9' }, 't0');
  assert.deepEqual([gone.reason, gone.cells], ['conflict', null]);
  assert.equal(l.fake.dump().rooms.length, 2);
});

test('a retry after a lost reply (same updated_at) succeeds without a duplicate or a false conflict', () => {
  const l = lab();
  l.edit({ action: 'init' });
  const insert = { id: 'r1', name: 'A', updated_at: 't1' };
  assert.equal(put(l, 'rooms', insert).ok, true);
  assert.equal(put(l, 'rooms', insert).ok, true);
  assert.equal(l.fake.dump().rooms.length, 2);
  const update = { id: 'r1', name: 'A2', updated_at: 't2' };
  assert.equal(put(l, 'rooms', update, 't1').ok, true);
  assert.equal(put(l, 'rooms', update, 't1').ok, true);
  assert.equal(l.fake.dump().rooms[1][col('rooms', 'name')], 'A2');
});

test('the view key cannot change anything', () => {
  const l = lab();
  l.edit({ action: 'init' });
  const before = JSON.stringify(l.fake.dump());
  assert.equal(l.view({ action: 'upsert', tab: 'rooms', id: 'r1', base: null, values: { id: 'r1', updated_at: 't' } }).reason, 'readonly');
  assert.equal(l.view({ action: 'init' }).reason, 'readonly');
  assert.equal(JSON.stringify(l.fake.dump()), before);
});

test('upsert to a tab with no header, or with no id column, asks for setup instead of guessing', () => {
  const l = lab({ rooms: [], floors: [['name', 'updated_at'], ['x', 't']], buildings: [['id', 'name']] });
  assert.equal(put(l, 'rooms', { id: 'r1', updated_at: 't' }).reason, 'setup');
  assert.equal(put(l, 'floors', { id: 'f1', updated_at: 't' }).reason, 'setup');
  assert.equal(put(l, 'buildings', { id: 'b1', updated_at: 't' }).reason, 'setup'); // no updated_at column
  assert.equal(put(l, 'equipment', { id: 'e1', updated_at: 't' }).reason, 'setup'); // tab does not exist yet
});

test('hand-edited cells: real dates read back as yyyy-MM-dd (or ISO with a time), numbers as numbers, blank tabs as empty', () => {
  const day = new Date('2026-12-02T00:00:00Z');
  const moment = new Date('2026-12-02T09:30:15Z');
  const l = lab({ contents: [['id', 'expiry', 'received', 'quantity'], ['a', day, moment, 12.5]], rooms: [] });
  const tabs = l.edit({ action: 'load' }).tabs;
  assert.deepEqual(tabs.contents[1], ['a', '2026-12-02', '2026-12-02T09:30:15.000Z', 12.5]);
  assert.deepEqual(tabs.rooms, []);
  assert.equal(tabs.floors, null);
});

test('rows go in even when the sheet runs out of rows (it is extended first)', () => {
  const l = lab({}, { maxRows: 3 });
  l.edit({ action: 'init' });
  for (const id of ['a', 'b', 'c', 'd']) assert.equal(put(l, 'rooms', { id, updated_at: `t${id}` }).ok, true, id);
  assert.equal(l.fake.dump().rooms.length, 5);
});

test('writes take the script lock once each and always let it go', () => {
  const l = lab();
  l.edit({ action: 'init' });
  put(l, 'rooms', { id: 'r1', updated_at: 't1' });
  put(l, 'rooms', { id: 'r1', updated_at: 't9' }, 'stale'); // a conflict
  assert.deepEqual(l.host.calls, { lock: 3, release: 3 });
  const sheet = l.fake.ss.getSheetByName('rooms');
  sheet.getRange = () => { throw new Error('boom'); };
  const r = put(l, 'rooms', { id: 'r2', updated_at: 't1' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'error');
  assert.match(r.message, /boom/);
  assert.deepEqual(l.host.calls, { lock: 4, release: 4 });
});

test('when the lock times out the write is refused as busy and nothing is written', () => {
  const opts = { lockFails: false };
  const l = lab({}, opts);
  l.edit({ action: 'init' });
  const before = JSON.stringify(l.fake.dump());
  opts.lockFails = true;
  const r = put(l, 'rooms', { id: 'r1', updated_at: 't1' });
  assert.deepEqual(r, { ok: false, reason: 'busy' });
  assert.equal(JSON.stringify(l.fake.dump()), before);
  assert.equal(l.host.calls.release, l.host.calls.lock);
});

test('an item with markup in its text is stored as plain text, untouched', () => {
  const l = lab();
  l.edit({ action: 'init' });
  const label = '<img src=x onerror=alert(1)>';
  put(l, 'contents', item('a1', { label }));
  assert.equal(l.edit({ action: 'load' }).tabs.contents[1][col('contents', 'label')], label);
});
