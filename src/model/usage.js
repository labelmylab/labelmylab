// What the Storage and Usage pages show: how each storage unit stands, what every instrument is doing, and who has been
// using what. Run history lives in the log tab beside the stock history (run_start / run_end rows whose content_id is the
// equipment id). Pure: every function takes rows and returns plain data.
import { blankRow, newId, nowIso } from './schema.js';
import { breadcrumb, childrenOf, getRow, locate } from './store.js';
import { effectiveStatus, remainingMs } from './status.js';
import { resolveKind } from '../catalog/catalog.js';
import { attention, contentsUnder, formatQty, storageWarnings } from './inventory.js';

const MIN = 60000;
const DAY = 86400000;
const eqRef = (id) => ({ kind: 'equipment', id });
const where = (ix, ref) => breadcrumb(ix, ref).slice(1, -1).map((n) => n.name).join(' › ');
const alive = (log) => (log ?? []).filter((l) => !l.deleted);
const at = (l) => String(l.updated_at ?? '');
const minutesBetween = (fromIso, toIso) => {
  const m = (Date.parse(toIso) - Date.parse(fromIso)) / MIN;
  return Number.isFinite(m) && m > 0 ? Math.round(m) : 0;
};

// ---- storage -----------------------------------------------------------------------------------------------

const EMPTY_ALERTS = () => ({ expired: 0, soon: 0, low: 0, out: 0, warnings: 0 });

/** One entry per storage unit (equipment that holds contents, or has something in it): problems first, then by name. */
export function storageUnits(ix, nowMs) {
  const a = attention(ix, nowMs);
  const alerts = new Map();
  const bump = (equipmentId, key) => {
    if (!equipmentId) return;
    if (!alerts.has(equipmentId)) alerts.set(equipmentId, EMPTY_ALERTS());
    alerts.get(equipmentId)[key]++;
  };
  for (const key of ['expired', 'soon', 'low', 'out']) for (const ref of a[key]) bump(locate(ix, ref).equipmentId, key);
  for (const w of a.warnings) bump(w.equipmentId, 'warnings');

  const units = [];
  for (const eq of ix.rows.equipment.values()) {
    const kind = resolveKind(eq);
    const stored = contentsUnder(ix, eq.id);
    if (!kind.holds && !stored.length) continue;
    const items = stored.filter((c) => c.type === 'item');
    const boxes = stored.filter((c) => c.type === 'box');
    const withItems = new Set(items.map((i) => i.parent_id));
    const kept = [...items, ...boxes.filter((b) => !withItems.has(b.id))];
    const tally = new Map();
    for (const row of kept) if (row.owner) tally.set(row.owner, (tally.get(row.owner) ?? 0) + 1);
    const newest = stored.filter((c) => c.updated_at).sort((x, y) => at(y).localeCompare(at(x)))[0];
    units.push({
      ref: eqRef(eq.id), name: eq.name || kind.name, path: where(ix, eqRef(eq.id)), tempC: Number.isFinite(eq.temp_c) ? eq.temp_c : kind.tempC,
      boxes: boxes.length, items: items.length,
      keepers: [...tally].map(([owner, count]) => ({ owner, count })).sort((x, y) => y.count - x.count || x.owner.localeCompare(y.owner)),
      alerts: alerts.get(eq.id) ?? EMPTY_ALERTS(),
      lastChange: newest ? { by: newest.updated_by, at: newest.updated_at } : null,
    });
  }
  const problems = (u) => Object.values(u.alerts).reduce((n, v) => n + v, 0);
  return units.sort((x, y) => Math.sign(problems(y)) - Math.sign(problems(x)) || problems(y) - problems(x) || x.name.localeCompare(y.name));
}

export function storageSummary(units) {
  const sum = { units: units.length, items: 0, expired: 0, soon: 0, low: 0, out: 0, warnings: 0 };
  for (const u of units) {
    sum.items += u.items;
    for (const k of ['expired', 'soon', 'low', 'out', 'warnings']) sum[k] += u.alerts[k];
  }
  return sum;
}

// ---- runs --------------------------------------------------------------------------------------------------

/** A log row for a run: planned minutes at the start, actual minutes (start to now) at the end. */
export function runLogRow(eq, action, user, now = nowIso()) {
  if (action !== 'run_start' && action !== 'run_end') throw new RangeError(`unknown run action: ${action}`);
  const delta = action === 'run_start' ? minutesBetween(eq.run_start, eq.run_end) : minutesBetween(eq.run_start, now);
  return {
    ...blankRow('log'), id: newId(), content_id: eq.id, action, delta, unit: 'min', note: eq.running_label ?? '',
    updated_at: now, updated_by: user,
  };
}

/** Every instrument and device: running (soonest finish first), done, then idle, with who used it last. */
export function equipmentNow(data, ix, nowMs) {
  const lastStart = new Map();
  for (const l of alive(data.log)) {
    if (l.action === 'run_start' && (!lastStart.has(l.content_id) || at(l) > at(lastStart.get(l.content_id)))) lastStart.set(l.content_id, l);
  }
  const order = { running: 0, done: 1, idle: 2 };
  const out = [];
  for (const eq of ix.rows.equipment.values()) {
    const kind = resolveKind(eq);
    if (!kind.runs) continue;
    const state = effectiveStatus(eq, nowMs);
    const last = lastStart.get(eq.id);
    out.push({
      ref: eqRef(eq.id), name: eq.name || kind.name, path: where(ix, eqRef(eq.id)), state,
      label: state === 'idle' ? '' : eq.running_label ?? '', user: state === 'idle' ? '' : eq.run_user ?? '',
      remainingMs: state === 'idle' ? null : remainingMs(eq, nowMs), endMs: Date.parse(eq.run_end),
      lastUsed: last ? { by: last.updated_by, at: last.updated_at } : null,
    });
  }
  const end = (e) => (Number.isFinite(e.endMs) ? e.endMs : Infinity);
  return out.sort((x, y) => order[x.state] - order[y.state] || (x.state === 'running' ? end(x) - end(y) : 0) || x.name.localeCompare(y.name));
}

/** Runs started in the last `days`, with the minutes each used: actual if collected, planned once it has passed, else so far. */
export function usageSummary(data, ix, nowMs, days) {
  const since = nowMs - days * DAY;
  const log = alive(data.log).sort((x, y) => at(x).localeCompare(at(y)));
  const starts = log.filter((l) => l.action === 'run_start');
  const people = new Map();
  const machines = new Map();
  const person = (u) => people.get(u) ?? people.set(u, { user: u, runs: 0, minutes: 0, takes: 0 }).get(u);
  let runs = 0;
  let minutes = 0;

  for (const s of starts) {
    const t = Date.parse(s.updated_at);
    if (!Number.isFinite(t) || t < since) continue;
    const next = starts.find((o) => o.content_id === s.content_id && at(o) > at(s));
    const end = log.find((l) => l.action === 'run_end' && l.content_id === s.content_id && at(l) >= at(s) && (!next || at(l) < at(next)));
    const planned = Number(s.delta) || 0;
    const used = end ? Number(end.delta) || 0 : t + planned * MIN <= nowMs ? planned : Math.max(0, Math.round((nowMs - t) / MIN));
    runs++;
    minutes += used;
    const p = person(s.updated_by);
    p.runs++;
    p.minutes += used;
    const m = machines.get(s.content_id) ?? { ref: eqRef(s.content_id), name: getRow(ix, eqRef(s.content_id))?.name || s.content_id, runs: 0, minutes: 0 };
    m.runs++;
    m.minutes += used;
    machines.set(s.content_id, m);
  }
  for (const l of log) {
    if (l.action === 'take' && Date.parse(l.updated_at) >= since) person(l.updated_by).takes++;
  }
  const rank = (x, y) => y.minutes - x.minutes || y.runs - x.runs;
  return { runs, minutes, people: [...people.values()].sort(rank), equipment: [...machines.values()].sort(rank) };
}

// ---- activity ----------------------------------------------------------------------------------------------

const num = (n) => String(Math.abs(Number(n) || 0));

/** Runs and stock changes together, newest first, in plain words. */
export function activityFeed(data, ix, limit = 50) {
  const feed = alive(data.log).sort((x, y) => at(y).localeCompare(at(x))).slice(0, limit).map((l) => {
    const by = l.updated_by || 'someone';
    if (l.action === 'run_start' || l.action === 'run_end') {
      const ref = eqRef(l.content_id);
      const name = getRow(ix, ref)?.name || l.content_id;
      const what = l.note || 'a run';
      const text = l.action === 'run_start' ? `${by} started ${what} on ${name} (${num(l.delta)} min)` : `${by} collected ${what} from ${name} after ${num(l.delta)} min`;
      return { at: l.updated_at, by, kind: l.action, text, ref };
    }
    const ref = { kind: 'content', id: l.content_id };
    const name = getRow(ix, ref)?.label || l.content_id;
    const unit = l.unit ? `${l.unit} ` : '';
    const text = l.action === 'take' ? `${by} took ${num(l.delta)} ${unit}of ${name}`
      : l.action === 'add' ? `${by} added ${num(l.delta)} ${unit}of ${name}`
        : `${by} set ${name} to ${formatQty(l.qty_after, l.unit)}`;
    return { at: l.updated_at, by, kind: l.action, text, ref };
  });
  return feed;
}
