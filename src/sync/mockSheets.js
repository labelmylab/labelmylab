// A localStorage-backed stand-in for the Sheets client (same shape), for development with ?mock=1 and for tests.
// Two browser tabs on the same origin share it, so cross-tab sync can be tried without any Google account.
import { TABS, rowsToObjects, objectToRow, idColumn, nowIso } from '../model/schema.js';
import { seedData } from '../model/seed.js';

const normalise = (tab, obj) => rowsToObjects(tab, [TABS[tab], objectToRow(TABS[tab], obj)]).objects[0];

export function createMockSheets({ storage = globalThis.localStorage, storageKey = 'labelmylab-mock', readonly = false } = {}) {
  const read = () => {
    try { return JSON.parse(storage.getItem(storageKey)) ?? {}; } catch { return {}; }
  };
  const save = (db) => storage.setItem(storageKey, JSON.stringify(db));

  return {
    async load() {
      const db = read();
      const data = Object.fromEntries(Object.keys(TABS).map((t) => [t, structuredClone(db[t] ?? [])]));
      const headers = Object.fromEntries(Object.keys(TABS).map((t) => [t, TABS[t].slice()]));
      return { data, headers, missing: Object.keys(TABS).filter((t) => !db[t]), skipped: 0 };
    },

    async upsert(tab, obj, baseUpdatedAt) {
      if (readonly) return { ok: false, reason: 'readonly' };
      const db = read();
      const rows = db[tab] ?? [];
      const idCol = idColumn(tab);
      const i = rows.findIndex((r) => r[idCol] === obj[idCol]);
      const fresh = obj.updated_at && obj.updated_at !== baseUpdatedAt ? obj.updated_at : nowIso();
      const next = normalise(tab, { ...obj, updated_at: fresh });
      if (baseUpdatedAt == null) {
        if (i >= 0) return { ok: false, reason: 'conflict', server: rows[i] };
        rows.push(next);
      } else {
        if (i < 0) return { ok: false, reason: 'conflict' };
        if (String(rows[i].updated_at ?? '') !== String(baseUpdatedAt)) return { ok: false, reason: 'conflict', server: rows[i] };
        rows[i] = next;
      }
      db[tab] = rows;
      save(db);
      return { ok: true, row: next };
    },

    async initialise() {
      const db = read();
      for (const tab of Object.keys(TABS)) db[tab] ??= [];
      const seed = seedData();
      if (!db.buildings.length && !db.floors.length && !db.rooms.length) {
        for (const tab of ['buildings', 'floors', 'rooms']) db[tab] = seed[tab].map((r) => normalise(tab, r));
      }
      if (!db.meta.length) db.meta = seed.meta.map((r) => normalise('meta', r));
      save(db);
    },
  };
}
