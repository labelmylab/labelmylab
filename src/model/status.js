// Run status derived from the row. "Done" is computed on each client and never written.

const time = (iso) => Date.parse(iso ?? '');

export function effectiveStatus(eq, nowMs) {
  if (eq.status === 'done') return 'done';
  if (eq.status !== 'running') return 'idle';
  const end = time(eq.run_end);
  return Number.isFinite(end) && nowMs > end ? 'done' : 'running';
}

/** ms left (>= 0), or null when there is no run or no usable end time. */
export function remainingMs(eq, nowMs) {
  const s = effectiveStatus(eq, nowMs);
  if (s === 'idle') return null;
  if (s === 'done') return 0;
  const end = time(eq.run_end);
  return Number.isFinite(end) ? Math.max(0, end - nowMs) : null;
}

/** 0..1, or null when start/end are unusable. */
export function progress(eq, nowMs) {
  if (effectiveStatus(eq, nowMs) === 'idle') return null;
  const start = time(eq.run_start);
  const end = time(eq.run_end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
}

export function formatCountdown(ms) {
  if (ms == null || !Number.isFinite(ms)) return 'running';
  if (ms <= 0) return 'done';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}h ${pad(m)}m` : `${m}m ${pad(s)}s`;
}
