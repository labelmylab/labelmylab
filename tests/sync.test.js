import test from 'node:test';
import assert from 'node:assert/strict';
import { createSync } from '../src/sync/sync.js';
import { createMockSheets } from '../src/sync/mockSheets.js';
import { rowsToObjects } from '../src/model/schema.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const blank = (tab, o) => rowsToObjects(tab, [Object.keys(o), Object.values(o)]).objects[0];
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setImmediate(r)); };
const tick = async (t, ms) => { t.mock.timers.tick(ms); await settle(); };
const timers = (t) => t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.parse('2026-12-02T10:00:00Z') });

/** The real mock client, with scripted one-shot results for upsert. */
function flaky(inner) {
  const w = {
    script: [], calls: [], loadFail: null,
    load: () => (w.loadFail ? Promise.reject(Object.assign(new Error('load failed'), { reason: w.loadFail })) : inner.load()),
    async upsert(tab, obj, base) {
      w.calls.push({ tab, id: obj.id ?? obj.key, base });
      return w.script.shift() ?? inner.upsert(tab, obj, base);
    },
    initialise: () => inner.initialise(),
  };
  return w;
}

async function setup(t, opts = {}) {
  timers(t);
  const storage = memStorage();
  const mock = createMockSheets({ storage, ...opts.mock });
  await mock.initialise();
  const other = createMockSheets({ storage });
  const client = flaky(mock);
  const toasts = [];
  const sync = createSync({ client, user: () => 'me@lab', onToast: (m) => toasts.push(m), storage: opts.cache ? storage : null, ...opts.sync });
  t.after(() => sync.stop());
  return { storage, mock, other, client, sync, toasts };
}

test('start loads and reports synced; the poll picks up a teammate write', async (t) => {
  const { other, sync } = await setup(t);
  const seen = [];
  sync.subscribe((data, status) => seen.push(status));
  await sync.start();
  assert.equal(sync.status(), 'synced');
  assert.equal(sync.getData().rooms.length, 1);
  await other.upsert('equipment', { id: 'e1', name: 'Theirs', updated_by: 'priya@lab' }, null);
  await tick(t, 15_000);
  assert.deepEqual(sync.getData().equipment.map((e) => e.name), ['Theirs']);
  assert.ok(seen.length > 0);
});

test('an edit shows immediately, is stamped, and resolves ok once written', async (t) => {
  const { mock, sync } = await setup(t);
  await sync.start();
  const p = sync.edit('equipment', blank('equipment', { id: 'e1', name: 'Mine' }));
  const local = sync.getData().equipment[0];
  assert.deepEqual([local.name, local.updated_by], ['Mine', 'me@lab']);
  assert.match(local.updated_at, /^2026-12-02T10:00:00/);
  assert.deepEqual(await p, { ok: true });
  assert.equal((await mock.load()).data.equipment[0].name, 'Mine');
});

test('a second edit of the same row builds on the first write instead of conflicting', async (t) => {
  const { mock, sync, client } = await setup(t);
  await sync.start();
  const first = await sync.edit('equipment', blank('equipment', { id: 'e1', name: 'A' }));
  const row = sync.getData().equipment[0];
  const second = await sync.edit('equipment', { ...row, name: 'B' });
  assert.deepEqual([first.ok, second.ok], [true, true]);
  assert.equal(client.calls[1].base, row.updated_at);
  assert.equal((await mock.load()).data.equipment[0].name, 'B');
});

test('a conflict toasts who changed it, shows the server row, and drops later edits to that row', async (t) => {
  const { other, sync, toasts } = await setup(t);
  await other.upsert('equipment', { id: 'e1', name: 'Original' }, null);
  await sync.start();
  const loaded = sync.getData().equipment[0];
  await other.upsert('equipment', { ...loaded, name: 'Priya was here', updated_by: 'priya@lab', updated_at: '2026-12-02T09:59:00.000Z' }, loaded.updated_at);
  const a = sync.edit('equipment', { ...loaded, name: 'Mine' });
  const b = sync.edit('equipment', { ...loaded, name: 'Mine again' });
  assert.deepEqual((await a).reason, 'conflict');
  assert.deepEqual((await b).reason, 'conflict');
  assert.equal(sync.getData().equipment[0].name, 'Priya was here');
  assert.ok(toasts.some((m) => m.includes('priya@lab')), toasts.join('|'));
});

test('a viewer: the edit is reverted and the status becomes readonly', async (t) => {
  const { sync } = await setup(t, { mock: { readonly: true } });
  await sync.start();
  const res = await sync.edit('equipment', blank('equipment', { id: 'e1', name: 'Nope' }));
  assert.deepEqual([res.ok, res.reason], [false, 'readonly']);
  assert.equal(sync.status(), 'readonly');
  assert.equal(sync.getData().equipment.length, 0);
  const again = await sync.edit('equipment', blank('equipment', { id: 'e2' }));
  assert.equal(again.reason, 'readonly');
});

test('expired sign-in keeps the edit queued and flushes after refresh', async (t) => {
  const { mock, sync, client } = await setup(t);
  await sync.start();
  client.script.push({ ok: false, reason: 'auth' });
  const p = sync.edit('equipment', blank('equipment', { id: 'e1', name: 'Queued' }));
  await settle();
  assert.equal(sync.status(), 'signin');
  assert.equal(sync.getData().equipment[0].name, 'Queued');
  await sync.refresh();
  assert.deepEqual(await p, { ok: true });
  assert.equal(sync.status(), 'synced');
  assert.equal((await mock.load()).data.equipment[0].name, 'Queued');
});

test('rate limiting and network errors retry at 1s, 2s, 4s… capped at 60s and lose nothing', async (t) => {
  const { mock, sync, client } = await setup(t);
  await sync.start();
  client.script.push(...Array.from({ length: 7 }, () => ({ ok: false, reason: 'rate' })), { ok: false, reason: 'network' });
  const p = sync.edit('equipment', blank('equipment', { id: 'e1', name: 'Patient' }));
  await settle();
  assert.equal(sync.status(), 'offline');
  assert.equal(client.calls.length, 1);
  for (const [wait, calls] of [[1000, 2], [2000, 3], [4000, 4], [8000, 5], [16000, 6], [32000, 7]]) {
    await tick(t, wait - 1);
    assert.equal(client.calls.length, calls - 1, `before ${wait}`);
    await tick(t, 1);
    assert.equal(client.calls.length, calls, `at ${wait}`);
  }
  await tick(t, 59_999);
  assert.equal(client.calls.length, 7);
  await tick(t, 1); // the 7th rate failure waits 60s (64s capped), then the network error, then success
  assert.equal(client.calls.length, 8);
  await tick(t, 60_000);
  assert.deepEqual(await p, { ok: true });
  assert.equal((await mock.load()).data.equipment[0].name, 'Patient');
  assert.equal(sync.status(), 'synced');
});

test('a poll never reverts a row that has a queued edit, nor retries early', async (t) => {
  const { mock, sync, client } = await setup(t, { sync: { pollMs: 300 } });
  await sync.start();
  client.script.push({ ok: false, reason: 'rate' });
  sync.edit('equipment', blank('equipment', { id: 'e1', name: 'Pending' }));
  await settle();
  await tick(t, 300); // a poll lands while the retry (1s) is still pending
  assert.equal(sync.getData().equipment[0].name, 'Pending');
  assert.equal(sync.status(), 'offline');
  assert.equal(client.calls.length, 1, 'the poll did not retry the write early');
  assert.equal((await mock.load()).data.equipment.length, 0);
});

test('when the first load fails, cached data is shown and the status is offline', async (t) => {
  const { storage, client } = await setup(t, { cache: true });
  const first = createSync({ client, user: () => 'me@lab', storage });
  await first.start();
  first.stop();
  await first.edit('equipment', blank('equipment', { id: 'e1', name: 'Cached' }));
  await first.refresh();
  client.loadFail = 'network';
  const second = createSync({ client, user: () => 'me@lab', storage });
  t.after(() => second.stop());
  await second.start();
  assert.equal(second.status(), 'offline');
  assert.deepEqual(second.getData().equipment.map((e) => e.name), ['Cached']);
});

test('an expired token at load shows the sign-in status', async (t) => {
  const { sync, client } = await setup(t);
  client.loadFail = 'auth';
  await sync.start();
  assert.equal(sync.status(), 'signin');
});

test('missingTabs reflects the last load', async (t) => {
  timers(t);
  const sync = createSync({ client: createMockSheets({ storage: memStorage() }), user: () => 'me@lab' });
  t.after(() => sync.stop());
  await sync.start();
  assert.equal(sync.missingTabs().length, 7);
});

test('a read-only load (a view-only link) shows readonly and refuses edits without calling the client', async (t) => {
  const { mock, client, sync } = await setup(t);
  client.load = async () => ({ ...(await mock.load()), readonly: true });
  await sync.start();
  await settle();
  assert.equal(sync.status(), 'readonly');
  const res = await sync.edit('rooms', { ...sync.getData().rooms[0], name: 'X' });
  assert.deepEqual([res.ok, res.reason], [false, 'readonly']);
  assert.equal(client.calls.length, 0);
});
