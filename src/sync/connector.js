// The lab's connection: a Google Apps Script web app attached to the lab's own sheet (see src/gateway/connector.gs).
// Same shape as the old Sheets client (load / upsert / initialise), plus the lab-link helpers. Nothing here talks to
// any address except the one lab address, and that address must be a Google script web app.
import { TABS, rowsToObjects, idColumn, nowIso } from '../model/schema.js';
import { seedData } from '../model/seed.js';

const TAB_NAMES = Object.keys(TABS);
const ADDRESS = /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+|macros)\/s\/([\w-]+)\/exec$/;
const REASON = { auth: 'auth', readonly: 'readonly', busy: 'rate', setup: 'setup' }; // anything else is retryable: 'network'
const MESSAGES = {
  auth: "This link no longer works: the lab's keys have changed. Ask the lab owner for the current link. (Owner: if you did not change them, paste the script from the app over the old one and deploy a New version.)",
  readonly: 'This link is view-only: it can look at the lab but not change it.',
  rate: 'Google is busy right now. Try again in a minute.',
  network: "Couldn't reach Google. Check your internet connection (and that nothing blocks script.google.com), then try again.",
  blocked: 'Google answered, but this page is not allowed to read the reply. This almost always means “Who has access” is not set to Anyone. In Apps Script press Deploy → Manage deployments, click the pencil, set Who has access to Anyone, choose “New version”, press Deploy, then try again.',
  setup: 'That address did not answer like the LabelMyLab script. In Deploy, choose Web app with “Who has access: Anyone”, and use the Web app URL (it ends in /exec).',
};

export class ConnectorError extends Error {
  constructor(reason, message) {
    super(message || MESSAGES[reason] || reason);
    this.reason = reason;
  }
}

export const isConnectorUrl = (url) => typeof url === 'string' && ADDRESS.test(url);
export const labIdOf = (url) => (isConnectorUrl(url) ? url.match(ADDRESS)[1] : '');

const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export const makeKeys = () => ({ edit: hex(), view: hex() });

/** The script text to paste into Apps Script: the template with this lab's two keys and the tab layout filled in. */
export const connectorSource = (template, keys) => template
  .replaceAll('__EDIT_KEY__', keys.edit)
  .replaceAll('__VIEW_KEY__', keys.view)
  .replace('/*TABS*/{}', () => JSON.stringify(TABS));

export const labLink = (origin, pathname, url, key) => `${origin}${pathname}#lab=${encodeURIComponent(url)}&k=${key}`;

/** A pasted lab link (or just its #… part) → { url, key }, or null when it is not a link to a Google script lab. */
export function parseLabLink(text) {
  const s = String(text ?? '').trim();
  const at = s.indexOf('#');
  if (at < 0) return null;
  const params = new URLSearchParams(s.slice(at + 1));
  const url = params.get('lab');
  const key = params.get('k') ?? '';
  return isConnectorUrl(url) && /^[\w-]{8,}$/.test(key) ? { url, key } : null;
}

/** A new timestamp that is never equal to `base` (the script treats an equal one as an edit it already has). */
function stampAfter(base) {
  const now = nowIso();
  return base && now <= base ? new Date(Date.parse(base) + 1).toISOString() : now;
}

const cellValue = (col, v) => (col === 'deleted' ? (v ? '1' : '') : v ?? '');

export function createConnectorClient({ url, key, fetch = (...a) => globalThis.fetch(...a) }) {
  let known = {};

  /** Does the address answer at all, even if this page may not read the answer? */
  async function reachable() {
    try {
      await fetch(url, { mode: 'no-cors' });
      return true;
    } catch {
      return false;
    }
  }

  async function call(body) {
    let res;
    try {
      res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key, ...body }) });
    } catch {
      // Offline, or Google answered something this page may not read (typically a sign-in page because the deployment is
      // not open to Anyone). A bare request that ignores CORS tells the two apart; writes skip it and just retry later.
      throw new ConnectorError(body.action !== 'upsert' && (await reachable()) ? 'blocked' : 'network');
    }
    let out;
    try { out = await res.json(); } catch { throw new ConnectorError('setup'); }
    if (!out || typeof out !== 'object') throw new ConnectorError('setup');
    return out;
  }
  const failure = (out) => new ConnectorError(REASON[out.reason] ?? 'network', out.reason === 'setup' ? out.message : undefined);

  async function load() {
    const out = await call({ action: 'load' });
    if (!out.ok) throw failure(out);
    const readonly = out.role === 'view';
    known = readonly ? { view: key } : { edit: key, view: out.viewKey };
    const data = {};
    const headers = {};
    const missing = [];
    let skipped = 0;
    for (const tab of TAB_NAMES) {
      const values = out.tabs?.[tab];
      headers[tab] = TABS[tab].slice();
      data[tab] = [];
      if (values == null) { missing.push(tab); continue; }
      const parsed = rowsToObjects(tab, values);
      data[tab] = parsed.objects;
      skipped += parsed.skipped;
      if (values[0]) headers[tab] = values[0].map((h) => String(h ?? '').trim());
    }
    return { data, headers, missing, skipped, readonly };
  }

  async function upsert(tab, obj, baseUpdatedAt) {
    try {
      const fresh = obj.updated_at && obj.updated_at !== baseUpdatedAt ? obj.updated_at : stampAfter(baseUpdatedAt);
      const next = { ...obj, updated_at: fresh };
      const values = {};
      for (const col of TABS[tab]) if (Object.hasOwn(next, col)) values[col] = cellValue(col, next[col]);
      const out = await call({ action: 'upsert', tab, id: String(obj[idColumn(tab)]), base: baseUpdatedAt ?? null, values });
      if (out.ok) return { ok: true, row: next };
      if (out.reason === 'conflict') {
        const server = out.cells ? rowsToObjects(tab, [out.header, out.cells]).objects[0] : undefined;
        return { ok: false, reason: 'conflict', ...(server && { server }) };
      }
      return { ok: false, reason: REASON[out.reason] ?? 'network' };
    } catch (e) {
      if (e instanceof ConnectorError) return { ok: false, reason: e.reason };
      throw e;
    }
  }

  async function write(tab, row) {
    const res = await upsert(tab, row, null);
    if (!res.ok) throw new ConnectorError(res.reason);
  }

  /** Create the tabs and a starter building, floor and room when the lab is empty. Safe to repeat. */
  async function initialise() {
    const out = await call({ action: 'init' });
    if (!out.ok) throw failure(out);
    const { data } = await load();
    const seed = seedData();
    if (!data.buildings.length && !data.floors.length && !data.rooms.length) {
      for (const tab of ['buildings', 'floors', 'rooms']) for (const row of seed[tab]) await write(tab, row);
    }
    if (!data.meta.length) for (const row of seed.meta) await write('meta', row);
  }

  return { load, upsert, initialise, keys: () => known };
}
