import test from 'node:test';
import assert from 'node:assert/strict';
import { createTweens, ease } from '../src/scene/tween.js';

test('ease is 0 at the start, 1 at the end and 0.5 in the middle', () => {
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.equal(ease(0.5), 0.5);
});

test('a tween progresses, ends exactly on its target, and resolves', async () => {
  const tw = createTweens();
  const seen = [];
  const done = tw.add({ duration: 100, from: 0, to: 10, onUpdate: (v) => seen.push(v) });
  assert.equal(tw.active(), true);
  tw.update(50);
  assert.ok(seen.at(-1) > 0 && seen.at(-1) < 10);
  tw.update(50);
  assert.equal(seen.at(-1), 10);
  await done;
  assert.equal(tw.active(), false);
});

test('a big time step still ends exactly on the target', async () => {
  const tw = createTweens();
  let last;
  const done = tw.add({ duration: 100, from: 5, to: 7, onUpdate: (v) => { last = v; } });
  tw.update(10_000);
  await done;
  assert.equal(last, 7);
});

test('a zero-duration tween resolves without any update', async () => {
  const tw = createTweens();
  let last;
  await tw.add({ duration: 0, from: 0, to: 3, onUpdate: (v) => { last = v; } });
  assert.equal(last, 3);
  assert.equal(tw.active(), false);
});

test('several tweens run together', async () => {
  const tw = createTweens();
  const a = [];
  const b = [];
  const pa = tw.add({ duration: 100, from: 0, to: 1, onUpdate: (v) => a.push(v) });
  const pb = tw.add({ duration: 200, from: 0, to: 1, onUpdate: (v) => b.push(v) });
  tw.update(100);
  await pa;
  assert.equal(tw.active(), true);
  tw.update(100);
  await pb;
  assert.equal(a.at(-1), 1);
  assert.equal(b.at(-1), 1);
  assert.equal(tw.active(), false);
});

test('with reduced motion a tween jumps to its target immediately', async () => {
  let reduced = true;
  const tw = createTweens({ reduced: () => reduced });
  let v;
  await tw.add({ duration: 1000, from: 0, to: 10, onUpdate: (x) => { v = x; } });
  assert.equal(v, 10);
  assert.equal(tw.active(), false);
  reduced = false;
  tw.add({ duration: 1000, from: 0, to: 10, onUpdate: (x) => { v = x; } });
  assert.equal(tw.active(), true);
});
