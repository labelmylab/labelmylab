import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveStatus, remainingMs, progress, formatCountdown } from '../src/model/status.js';

const now = Date.parse('2026-12-02T10:00:00Z');
const eq = (o) => ({ status: 'running', run_start: '', run_end: '', ...o });

test('running with a future end stays running and reports time left', () => {
  const e = eq({ run_end: '2026-12-02T10:30:00Z' });
  assert.equal(effectiveStatus(e, now), 'running');
  assert.equal(remainingMs(e, now), 1_800_000);
});

test('running past its end is displayed as done', () => {
  const e = eq({ run_end: '2026-12-02T09:00:00Z' });
  assert.equal(effectiveStatus(e, now), 'done');
  assert.equal(remainingMs(e, now), 0);
});

test('done stays done; idle stays idle even with a run_end', () => {
  assert.equal(effectiveStatus(eq({ status: 'done' }), now), 'done');
  assert.equal(effectiveStatus(eq({ status: 'idle', run_end: '2026-12-02T11:00:00Z' }), now), 'idle');
});

test('unknown status values are treated as idle', () => {
  assert.equal(effectiveStatus(eq({ status: '' }), now), 'idle');
  assert.equal(effectiveStatus(eq({ status: 'banana' }), now), 'idle');
});

test('running with a blank or invalid run_end has no countdown and never NaN', () => {
  for (const run_end of ['', 'garbage', undefined]) {
    const e = eq({ run_end });
    assert.equal(effectiveStatus(e, now), 'running');
    assert.equal(remainingMs(e, now), null);
    assert.equal(progress(e, now), null);
  }
});

test('end before start gives no progress but a sane remaining time', () => {
  const e = eq({ run_start: '2026-12-02T11:00:00Z', run_end: '2026-12-02T10:30:00Z' });
  assert.equal(progress(e, now), null);
  const r = remainingMs(e, now);
  assert.ok(Number.isFinite(r) && r >= 0);
});

test('progress is the elapsed fraction clamped to 0..1', () => {
  const e = eq({ run_start: '2026-12-02T09:00:00Z', run_end: '2026-12-02T11:00:00Z' });
  assert.equal(progress(e, now), 0.5);
  assert.equal(progress(e, Date.parse('2026-12-02T08:00:00Z')), 0);
  assert.equal(progress(e, Date.parse('2026-12-02T12:00:00Z')), 1);
});

test('formatCountdown', () => {
  assert.equal(formatCountdown(3_905_000), '1h 05m');
  assert.equal(formatCountdown(252_000), '4m 12s');
  assert.equal(formatCountdown(45_000), '0m 45s');
  assert.equal(formatCountdown(0), 'done');
  assert.equal(formatCountdown(-5), 'done');
  assert.equal(formatCountdown(null), 'running');
  assert.equal(formatCountdown(NaN), 'running');
});
