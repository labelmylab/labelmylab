import test from 'node:test';
import assert from 'node:assert/strict';
import { initials, avatarColor, makeStatusRing } from '../src/scene/badges.js';

test('initials come from the first two parts of a name or email', () => {
  assert.equal(initials('priya.shah@lab.org'), 'PS');
  assert.equal(initials('Priya Shah'), 'PS');
  assert.equal(initials('Priya'), 'P');
  assert.equal(initials('sam_k-lee@x.io'), 'SK');
  assert.equal(initials('  '), '?');
  assert.equal(initials(''), '?');
  assert.equal(initials(undefined), '?');
});

test('avatarColor is stable per person and differs between people', () => {
  assert.equal(avatarColor('priya@lab'), avatarColor('priya@lab'));
  assert.notEqual(avatarColor('priya@lab'), avatarColor('sam@lab'));
  assert.match(avatarColor('priya@lab'), /^hsl\(\d{1,3} 55% 52%\)$/);
});

test('the status ring shows only for running or done, and its arc is the time left', () => {
  const ring = makeStatusRing();
  ring.update('idle', null, false);
  assert.equal(ring.object.visible, false);
  ring.update('running', 0.5, false);
  assert.equal(ring.object.visible, true);
  assert.ok(Math.abs(ring.arc() - Math.PI) < 0.05, `half full, got ${ring.arc()}`);
  ring.update('running', null, false); // no end time known: a full, pulsing ring
  assert.ok(Math.abs(ring.arc() - 2 * Math.PI) < 1e-6);
  ring.update('done', 1, false);
  assert.equal(ring.object.visible, true);
  assert.equal(ring.color(), 0x2e9d5b);
  ring.update('idle', null, false);
  assert.equal(ring.object.visible, false);
});

test('with reduced motion the ring does not pulse', () => {
  const ring = makeStatusRing();
  ring.update('done', 1, true, 0);
  const a = ring.object.scale.x;
  ring.update('done', 1, true, 300);
  assert.equal(ring.object.scale.x, a);
  ring.update('done', 1, false, 0);
  const b = ring.object.scale.x;
  ring.update('done', 1, false, 300);
  assert.notEqual(ring.object.scale.x, b);
});
