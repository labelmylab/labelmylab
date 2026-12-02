// Sync engine: polls the sheet, applies edits optimistically, and writes them back one row at a time.
// Never overwrites a teammate's change (the client reports a conflict and we show the server row),
// never loses a queued edit (auth/offline errors keep it and retry), and never retries early because of a poll.
import { TABS, idColumn, nowIso } from '../model/schema.js';

const TAB_NAMES = Object.keys(TABS);
const emptyData = () => Object.fromEntries(TAB_NAMES.map((t) => [t, []]));

export function createSync({ client, user = () => '', pollMs = 15000, onToast = () => {}, storage = null, cacheKey = 'labelmylab-cache' }) {
  let data = emptyData();
  let status = 'syncing';
  let missing = [];
  let readonlyMode = false;
  let everLoaded = false;
  const bases = new Map(); // "tab:id" -> updated_at as last known on the server (absent = never saved)
  const serverRows = new Map(); // "tab:id" -> last known server row, for reverting
  const queue = []; // { tab, id, key, resolvers[] } in FIFO order
  const subs = new Set();
  let flushing = false;
  let retryTimer = null;
  let backoff = 0;
  let interval = null;
  let inflight = null;
  let onVisible = null;

  const keyOf = (tab, id) => `${tab}:${id}`;
  const find = (tab, id) => data[tab].find((r) => r[idColumn(tab)] === id);
  const pending = (key) => queue.some((e) => e.key === key);
  const notify = () => subs.forEach((fn) => fn(data, status));
  const setStatus = (s) => { status = s; notify(); };

  function putLocal(tab, row) {
    const idc = idColumn(tab);
    const i = data[tab].findIndex((r) => r[idc] === row[idc]);
    data = { ...data, [tab]: i >= 0 ? data[tab].map((r, j) => (j === i ? row : r)) : [...data[tab], row] };
  }
  function removeLocal(tab, id) {
    data = { ...data, [tab]: data[tab].filter((r) => r[idColumn(tab)] !== id) };
  }
  function revert(e) {
    const server = serverRows.get(e.key);
    if (server) putLocal(e.tab, server);
    else removeLocal(e.tab, e.id);
  }
  const finish = (e, result) => e.resolvers.forEach((r) => r(result));

  function stamp(prev) {
    let s = nowIso();
    if (prev && s <= prev) s = new Date(Date.parse(prev) + 1).toISOString(); // two edits in one millisecond must still differ
    return s;
  }

  function edit(tab, obj) {
    if (readonlyMode) return Promise.resolve({ ok: false, reason: 'readonly' });
    const idc = idColumn(tab);
    const prev = find(tab, obj[idc]);
    const row = { ...obj, updated_at: stamp(prev?.updated_at), updated_by: user() };
    const key = keyOf(tab, row[idc]);
    putLocal(tab, row);
    notify();
    return new Promise((resolve) => {
      const waiting = queue.find((e) => e.key === key && !(flushing && e === queue[0])); // not yet sent: coalesce
      if (waiting) waiting.resolvers.push(resolve);
      else queue.push({ tab, id: row[idc], key, resolvers: [resolve] });
      flush();
    });
  }

  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      while (queue.length && !readonlyMode) {
        const e = queue[0];
        const local = find(e.tab, e.id);
        if (!local) { queue.shift(); finish(e, { ok: true }); continue; }
        const res = await client.upsert(e.tab, local, bases.get(e.key) ?? null);
        if (res.ok) {
          queue.shift();
          bases.set(e.key, res.row.updated_at);
          serverRows.set(e.key, res.row);
          const cur = find(e.tab, e.id);
          if (cur) putLocal(e.tab, { ...cur, updated_at: res.row.updated_at });
          backoff = 0;
          finish(e, { ok: true });
          if (!queue.length) setStatus('synced'); else notify();
        } else if (res.reason === 'conflict') {
          queue.shift();
          for (let i = queue.length - 1; i >= 0; i--) {
            if (queue[i].key === e.key) finish(queue.splice(i, 1)[0], { ok: false, reason: 'conflict' });
          }
          if (res.server) {
            putLocal(e.tab, res.server);
            serverRows.set(e.key, res.server);
            bases.set(e.key, res.server.updated_at);
          } else {
            removeLocal(e.tab, e.id);
            serverRows.delete(e.key);
            bases.delete(e.key);
          }
          onToast(`${res.server?.updated_by || 'Someone'} changed this a moment ago`);
          finish(e, { ok: false, reason: 'conflict' });
          notify();
        } else if (res.reason === 'readonly') {
          readonlyMode = true;
          for (const dropped of queue.splice(0)) { revert(dropped); finish(dropped, { ok: false, reason: 'readonly' }); }
          setStatus('readonly');
        } else if (res.reason === 'auth') {
          setStatus('signin'); // keep the queue; refresh() once the link works again flushes it
          return;
        } else {
          setStatus('offline');
          backoff = Math.min(60000, backoff ? backoff * 2 : 1000);
          retryTimer = setTimeout(() => { retryTimer = null; flush(); }, backoff);
          return;
        }
      }
    } finally {
      flushing = false;
    }
  }

  function merge(server) {
    const next = {};
    for (const tab of TAB_NAMES) {
      const idc = idColumn(tab);
      const out = [];
      const seen = new Set();
      for (const r of server[tab] ?? []) {
        const key = keyOf(tab, r[idc]);
        seen.add(key);
        serverRows.set(key, r);
        if (pending(key)) out.push(find(tab, r[idc]) ?? r);
        else { out.push(r); bases.set(key, r.updated_at); }
      }
      for (const r of data[tab]) if (!seen.has(keyOf(tab, r[idc])) && pending(keyOf(tab, r[idc]))) out.push(r);
      next[tab] = out;
    }
    data = next;
  }

  function restoreCache() {
    try {
      const cached = JSON.parse(storage?.getItem(cacheKey) ?? 'null');
      if (cached) data = { ...emptyData(), ...cached };
    } catch { /* no usable cache */ }
  }

  async function doLoad() {
    try {
      const res = await client.load();
      everLoaded = true;
      if (res.readonly) readonlyMode = true; // a view-only link
      missing = res.missing;
      merge(res.data);
      try { storage?.setItem(cacheKey, JSON.stringify(res.data)); } catch { /* cache is best effort */ }
      if (!queue.length) setStatus(readonlyMode ? 'readonly' : 'synced');
      else notify();
    } catch (e) {
      if (!everLoaded) restoreCache();
      setStatus(e?.reason === 'auth' ? 'signin' : 'offline');
    }
  }

  function poll(force) {
    inflight ??= doLoad().finally(() => { inflight = null; });
    return inflight.then(() => (force || !retryTimer ? flush() : undefined));
  }

  function refresh() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    return poll(true);
  }

  function stop() {
    clearInterval(interval);
    clearTimeout(retryTimer);
    interval = retryTimer = null;
    if (onVisible && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    onVisible = null;
  }

  function start() {
    stop();
    readonlyMode = false;
    interval = setInterval(() => poll(false), pollMs);
    if (typeof document !== 'undefined') {
      onVisible = () => { if (!document.hidden) poll(false); };
      document.addEventListener('visibilitychange', onVisible);
    }
    return poll(true);
  }

  return {
    start, stop, refresh, edit,
    getData: () => data,
    status: () => status,
    missingTabs: () => missing,
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}
