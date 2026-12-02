import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TABS } from '../src/model/schema.js';
import { fakeSpreadsheet } from '../src/dev/fakeSpreadsheet.js';
import { loadConnector, connectorFetch } from '../src/dev/connectorHost.js';
import {
  ConnectorError, isConnectorUrl, labIdOf, makeKeys, connectorSource, labLink, parseLabLink, createConnectorClient,
} from '../src/sync/connector.js';

const TEMPLATE = readFileSync(new URL('../src/gateway/connector.gs', import.meta.url), 'utf8');
const URL1 = 'https://script.google.com/macros/s/AKfy_1-x/exec';

/** A deployed lab: the real script on a fake spreadsheet, reached through a fetch that records every request. */
function deploy({ initial = {} } = {}) {
  const keys = makeKeys();
  const fake = fakeSpreadsheet(initial);
  const host = loadConnector(connectorSource(TEMPLATE, keys), fake.ss);
  const requests = [];
  const inner = connectorFetch({ [URL1]: host });
  const fetch = async (url, opts) => { requests.push({ url, method: opts?.method, headers: opts?.headers }); return inner(url, opts); };
  const client = (key = keys.edit, f = fetch) => createConnectorClient({ url: URL1, key, fetch: f });
  return { keys, fake, host, requests, fetch, client };
}
const ok = (json) => async () => ({ ok: true, status: 200, json });

test('isConnectorUrl accepts only Google script web-app addresses', () => {
  for (const good of [URL1, 'https://script.google.com/a/macros/example.org/s/AKfy_1-x/exec']) assert.equal(isConnectorUrl(good), true, good);
  for (const bad of [
    'http://script.google.com/macros/s/AKfy/exec', 'https://evil.example/macros/s/x/exec', 'https://script.google.com.evil.example/macros/s/x/exec',
    'https://script.google.com/macros/s/x/dev', 'https://script.google.com/macros/s/x', '', undefined, null, 5,
  ]) assert.equal(isConnectorUrl(bad), false, String(bad));
  assert.equal(labIdOf(URL1), 'AKfy_1-x');
});

test('makeKeys gives two different 32-character hex keys; connectorSource fills in keys and tabs', () => {
  const keys = makeKeys();
  assert.match(keys.edit, /^[0-9a-f]{32}$/);
  assert.match(keys.view, /^[0-9a-f]{32}$/);
  assert.notEqual(keys.edit, keys.view);
  assert.notEqual(makeKeys().edit, keys.edit);
  const source = connectorSource(TEMPLATE, keys);
  assert.ok(source.includes(`var EDIT_KEY = '${keys.edit}'`) && source.includes(`var VIEW_KEY = '${keys.view}'`));
  assert.ok(source.includes(JSON.stringify(TABS)));
  assert.equal(source.includes('__EDIT_KEY__') || source.includes('__VIEW_KEY__') || source.includes('/*TABS*/{}'), false);
});

test('lab links round-trip, also when pasted with spaces or as a bare hash, and refuse other hosts', () => {
  const key = 'abcdef0123456789';
  const link = labLink('https://me.github.io', '/labelmylab/', URL1, key);
  assert.equal(link, `https://me.github.io/labelmylab/#lab=${encodeURIComponent(URL1)}&k=${key}`);
  assert.deepEqual(parseLabLink(link), { url: URL1, key });
  assert.deepEqual(parseLabLink(`  ${link}\n`), { url: URL1, key });
  assert.deepEqual(parseLabLink(link.slice(link.indexOf('#'))), { url: URL1, key });
  const evil = `https://x/#lab=${encodeURIComponent('https://evil.example/macros/s/x/exec')}&k=${key}`;
  for (const bad of [evil, `https://x/#lab=${encodeURIComponent(URL1)}`, `https://x/#lab=${encodeURIComponent(URL1)}&k=short`, 'hello', '', undefined, 'https://x/#sheet=abc']) {
    assert.equal(parseLabLink(bad), null, String(bad));
  }
});

test('a new lab: load says every tab is missing, initialise builds and seeds it, a second initialise changes nothing', async () => {
  const d = deploy();
  const c = d.client();
  assert.deepEqual((await c.load()).missing, Object.keys(TABS));
  await c.initialise();
  const after = await c.load();
  assert.deepEqual(after.missing, []);
  assert.deepEqual([after.data.buildings.length, after.data.floors.length, after.data.rooms.length, after.data.meta.length], [1, 1, 1, 1]);
  assert.equal(after.readonly, false);
  assert.deepEqual(c.keys(), { edit: d.keys.edit, view: d.keys.view });
  const before = JSON.stringify(d.fake.dump());
  await c.initialise();
  assert.equal(JSON.stringify(d.fake.dump()), before);
});

test('rows round-trip as typed, markup stays text, and columns the app does not know are kept', async () => {
  const d = deploy({ initial: { equipment: [['id', 'name', 'x', 'extra', 'updated_at', 'deleted'], ['e1', 'Old', '1.5', 'keepme', 'T1', '']] } });
  const c = d.client();
  await c.initialise();
  const first = (await c.load()).data.equipment[0];
  assert.deepEqual([first.id, first.name, first.x], ['e1', 'Old', 1.5]);
  const res = await c.upsert('equipment', { ...first, name: '<b>Freezer</b>', x: 0.3, updated_at: 'T2' }, 'T1');
  assert.equal(res.ok, true);
  assert.equal(res.row.updated_at, 'T2');
  const again = (await c.load()).data.equipment[0];
  assert.deepEqual([again.name, again.x, again.updated_at], ['<b>Freezer</b>', 0.3, 'T2']);
  assert.equal(d.fake.dump().equipment[1][3], 'keepme');
  const ins = await c.upsert('contents', { id: '00123456', label: '1e5', quantity: 0.1, updated_at: 'T3', deleted: false }, null);
  assert.equal(ins.ok, true);
  const item = (await c.load()).data.contents[0];
  assert.deepEqual([item.id, item.label, item.quantity], ['00123456', '1e5', 0.1]);
});

test('an upsert whose updated_at was not changed gets a fresh stamp, and deleted is written as 1', async () => {
  const d = deploy();
  const c = d.client();
  await c.initialise();
  const room = (await c.load()).data.rooms[0];
  const res = await c.upsert('rooms', { ...room, deleted: true }, room.updated_at);
  assert.equal(res.ok, true);
  assert.notEqual(res.row.updated_at, room.updated_at);
  const stored = d.fake.dump().rooms[1];
  assert.equal(stored[TABS.rooms.indexOf('deleted')], '1');
  assert.equal((await c.load()).data.rooms[0].deleted, true);
});

test('a stale write comes back as a conflict carrying the stored row; repeating a finished write is fine', async () => {
  const d = deploy();
  const c = d.client();
  await c.initialise();
  const room = (await c.load()).data.rooms[0];
  const mine = { ...room, name: 'Mine', updated_at: 'T2' };
  assert.equal((await c.upsert('rooms', mine, room.updated_at)).ok, true);
  assert.equal((await c.upsert('rooms', mine, room.updated_at)).ok, true); // retry after a lost reply
  const late = await c.upsert('rooms', { ...room, name: 'Late', updated_at: 'T3' }, room.updated_at);
  assert.equal(late.ok, false);
  assert.equal(late.reason, 'conflict');
  assert.equal(late.server.name, 'Mine');
  assert.equal(late.server.updated_at, 'T2');
  assert.equal((await c.load()).data.rooms.length, 1);
  const gone = await c.upsert('rooms', { ...room, id: 'nope1234', updated_at: 'T9' }, 'T0');
  assert.deepEqual([gone.ok, gone.reason, gone.server], [false, 'conflict', undefined]);
});

test('a view-only client sees the lab but cannot change it, and does not learn the edit key', async () => {
  const d = deploy();
  await d.client().initialise();
  const v = d.client(d.keys.view);
  const loaded = await v.load();
  assert.equal(loaded.readonly, true);
  assert.deepEqual(v.keys(), { view: d.keys.view });
  assert.equal(loaded.data.rooms.length, 1);
  const res = await v.upsert('rooms', { ...loaded.data.rooms[0], name: 'X', updated_at: 'T9' }, loaded.data.rooms[0].updated_at);
  assert.deepEqual([res.ok, res.reason], [false, 'readonly']);
  await assert.rejects(v.initialise(), (e) => e instanceof ConnectorError && e.reason === 'readonly');
});

test('a wrong key is an auth failure with a message about the script and its keys', async () => {
  const d = deploy();
  const bad = d.client('0'.repeat(32));
  await assert.rejects(bad.load(), (e) => e.reason === 'auth' && /keys/.test(e.message));
  const res = await bad.upsert('rooms', { id: 'r1', updated_at: 'T' }, null);
  assert.deepEqual([res.ok, res.reason], [false, 'auth']);
  assert.equal(JSON.stringify(d.fake.dump()).includes('r1'), false);
});

test('network trouble and pages that are not the script give readable errors, never a crash', async () => {
  const d = deploy();
  const down = d.client(d.keys.edit, async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(down.load(), (e) => e instanceof ConnectorError && e.reason === 'network');
  assert.deepEqual(await down.upsert('rooms', { id: 'r1', updated_at: 'T' }, null), { ok: false, reason: 'network' });

  const html = d.client(d.keys.edit, ok(async () => { throw new SyntaxError('Unexpected token <'); }));
  await assert.rejects(html.load(), (e) => e.reason === 'setup' && /Anyone/.test(e.message) && /Web app/.test(e.message));
  assert.deepEqual(await html.upsert('rooms', { id: 'r1', updated_at: 'T' }, null), { ok: false, reason: 'setup' });

  const odd = d.client(d.keys.edit, ok(async () => 'just a string'));
  await assert.rejects(odd.load(), (e) => e.reason === 'setup');
});

test('script replies map to the reasons the sync engine knows: busy is a rate limit, script errors are retryable', async () => {
  const d = deploy();
  const say = (out) => d.client(d.keys.edit, ok(async () => out));
  assert.deepEqual(await say({ ok: false, reason: 'busy' }).upsert('rooms', { id: 'a', updated_at: 'T' }, null), { ok: false, reason: 'rate' });
  assert.deepEqual(await say({ ok: false, reason: 'error', message: 'boom' }).upsert('rooms', { id: 'a', updated_at: 'T' }, null), { ok: false, reason: 'network' });
  await assert.rejects(say({ ok: false, reason: 'setup', message: 'Open Apps Script from the sheet' }).load(), (e) => e.reason === 'setup' && /Open Apps Script/.test(e.message));
});

test('every request goes to the lab address only, as a plain-text POST (no pre-flight)', async () => {
  const d = deploy();
  const c = d.client();
  await c.initialise();
  await c.load();
  assert.ok(d.requests.length > 3);
  for (const r of d.requests) {
    assert.equal(r.url, URL1);
    assert.equal(r.method, 'POST');
    assert.match(r.headers['Content-Type'], /^text\/plain/);
  }
});

test('Google answers but the browser is not allowed to read the reply: explained as the "Who has access" setting, not as being offline', async () => {
  const d = deploy();
  const calls = [];
  const blocked = async (url, opts) => {
    calls.push(opts?.mode ?? 'cors');
    if (opts?.mode === 'no-cors') return { type: 'opaque', ok: false, status: 0 }; // reachable, but unreadable
    throw new TypeError('Failed to fetch');
  };
  await assert.rejects(d.client(d.keys.edit, blocked).load(), (e) => e instanceof ConnectorError && e.reason === 'blocked'
    && /Anyone/.test(e.message) && /Manage deployments/.test(e.message) && /New version/.test(e.message));
  assert.deepEqual(calls, ['cors', 'no-cors']);
});

test('really offline stays a network problem, and a failed write does not make an extra request', async () => {
  const d = deploy();
  const seen = [];
  const offline = async (url, opts) => { seen.push(opts?.mode ?? 'cors'); throw new TypeError('Failed to fetch'); };
  await assert.rejects(d.client(d.keys.edit, offline).load(), (e) => e.reason === 'network' && /Google/.test(e.message));
  const before = seen.length;
  assert.deepEqual(await d.client(d.keys.edit, offline).upsert('rooms', { id: 'r1', updated_at: 'T' }, null), { ok: false, reason: 'network' });
  assert.equal(seen.length, before + 1);
});
