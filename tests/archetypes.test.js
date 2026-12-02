import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARCHETYPES } from '../src/scene/archetypes/index.js';
import { createTweens } from '../src/scene/tween.js';
import { ARCHETYPE_NAMES } from '../src/catalog/catalog.js';

const spec = (o = {}) => ({ w: 0.8, d: 0.7, h: 1.2, color: '#e8edf1', name: 'Thing', kind: 'thing', tempC: null, holds: false, slots: 4, ...o });
const sig = (obj) => {
  obj.updateMatrixWorld(true);
  const out = [];
  obj.traverse((o) => out.push(...o.matrixWorld.elements.map((n) => Math.round(n * 1e5) / 1e5)));
  return out.join(',');
};
const settle = async (tweens, promise) => { tweens.update(10_000); await promise; };

test('every archetype builds a model that sits on the floor within its footprint', () => {
  for (const [name, build] of Object.entries(ARCHETYPES)) {
    const s = spec();
    const model = build(s, createTweens());
    assert.ok(model.group.children.length > 0, name);
    const box = new THREE.Box3().setFromObject(model.group);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(box.min.y > -0.001, `${name} below the floor`);
    assert.ok(size.x >= s.w * 0.9 && size.x <= s.w + 0.1, `${name} width ${size.x}`);
    assert.ok(size.y >= s.h * 0.8 && size.y <= s.h + 0.1, `${name} height ${size.y}`);
    assert.ok(size.z >= s.d * 0.9 && size.z <= s.d + 0.1, `${name} depth ${size.z}`);
    const c = box.getCenter(new THREE.Vector3());
    assert.ok(Math.abs(c.x) < 0.06 && Math.abs(c.z) < 0.06, `${name} off-centre (${c.x}, ${c.z})`);
  }
});

test('doors open and close: the scene graph changes when opened and returns when closed', async () => {
  for (const name of ['upright_door', 'bench_door']) {
    const tweens = createTweens();
    const model = ARCHETYPES[name](spec(), tweens);
    const closed = sig(model.group);
    await settle(tweens, model.setOpen(true));
    assert.notEqual(sig(model.group), closed, `${name} did not move when opened`);
    await settle(tweens, model.setOpen(false));
    assert.equal(sig(model.group), closed, `${name} did not return when closed`);
  }
});

test('surfaces and custom boxes have nothing to open', async () => {
  for (const name of ['surface', 'custom']) {
    const tweens = createTweens();
    const model = ARCHETYPES[name](spec(), tweens);
    const before = sig(model.group);
    await settle(tweens, model.setOpen(true));
    assert.equal(sig(model.group), before, name);
  }
});

test('every archetype named in the design exists', () => {
  assert.deepEqual(Object.keys(ARCHETYPES).sort(), [...ARCHETYPE_NAMES].sort());
});

test('lids, doors, sashes and trays move when opened and return exactly when closed', async () => {
  const cases = [
    ['upright_door', {}], ['chest_lid', {}], ['bench_door', {}], ['bench_lid', {}], ['hood', {}],
    ['storage_cabinet', {}], ['instrument', { detail: 'tray' }], ['instrument', { detail: 'door' }],
  ];
  for (const [name, extra] of cases) {
    const tweens = createTweens();
    const model = ARCHETYPES[name](spec(extra), tweens);
    const closed = sig(model.group);
    await settle(tweens, model.setOpen(true));
    assert.notEqual(sig(model.group), closed, `${name} ${JSON.stringify(extra)} did not move when opened`);
    await settle(tweens, model.setOpen(false));
    assert.equal(sig(model.group), closed, `${name} ${JSON.stringify(extra)} did not return when closed`);
  }
});

test('things with nothing to open stay still', async () => {
  for (const [name, extra] of [['surface', {}], ['custom', {}], ['fixture', {}], ['instrument', {}]]) {
    const tweens = createTweens();
    const model = ARCHETYPES[name](spec(extra), tweens);
    const before = sig(model.group);
    await settle(tweens, model.setOpen(true));
    assert.equal(sig(model.group), before, name);
  }
});

test('drawers and baskets slide out and back, and expose where boxes sit', async () => {
  for (const name of ['upright_door', 'chest_lid', 'storage_cabinet']) {
    const tweens = createTweens();
    const model = ARCHETYPES[name](spec({ holds: true, slots: 3 }), tweens);
    assert.ok(model.slotGroup(0) && model.slotGroup(2), `${name} slot groups`);
    assert.equal(model.slotGroup(3), null, `${name} has exactly 3 slots`);
    assert.ok(model.slotInfo.innerW > 0 && model.slotInfo.innerD > 0, `${name} slot size`);
    const rest = sig(model.group);
    await settle(tweens, model.focus(1));
    assert.notEqual(sig(model.group), rest, `${name} slot did not move`);
    await settle(tweens, model.focus(null));
    assert.equal(sig(model.group), rest, `${name} slot did not return`);
  }
});

test('storage without contents data has no slots', () => {
  for (const name of ['upright_door', 'chest_lid', 'storage_cabinet']) {
    const model = ARCHETYPES[name](spec({ holds: false }), createTweens());
    assert.equal(model.slotGroup(0), null, name);
  }
});

const DETAILS = ['scan', 'trace', 'spectrum', 'laser', 'stage', 'arm', 'flash', 'tray'];
const RUNNING = [
  ['upright_door', { tempC: 37 }], ['chest_lid', {}], ['bench_door', {}], ['bench_lid', {}], ['hood', {}], ['instrument', {}],
  ...DETAILS.map((detail) => ['instrument', { detail }]),
  ['custom', {}],
];
const nameOf = ([n, e]) => `${n} ${JSON.stringify(e)}`;
const at = (model, t, state = 'running', reduced = false) => {
  model.tick(t, state, 0.2, reduced);
  return sig(model.group);
};

test('a running machine moves as time passes', () => {
  for (const c of RUNNING) {
    const model = ARCHETYPES[c[0]](spec(c[1]), createTweens());
    const first = at(model, 0);
    assert.notEqual(at(model, 500), first, `${nameOf(c)} did not move while running`);
  }
});

test('an idle machine holds still', () => {
  for (const c of RUNNING) {
    const model = ARCHETYPES[c[0]](spec(c[1]), createTweens());
    const first = at(model, 0, 'idle');
    assert.equal(at(model, 500, 'idle'), first, `${nameOf(c)} moved while idle`);
  }
});

test('with reduced motion nothing moves, even while running', () => {
  for (const c of RUNNING) {
    const model = ARCHETYPES[c[0]](spec(c[1]), createTweens());
    const first = at(model, 0, 'running', true);
    assert.equal(at(model, 500, 'running', true), first, `${nameOf(c)} moved under reduced motion`);
  }
});

test('done returns the model to its resting pose', () => {
  for (const c of RUNNING) {
    const model = ARCHETYPES[c[0]](spec(c[1]), createTweens());
    const rest = sig(model.group);
    at(model, 0);
    at(model, 400);
    assert.equal(at(model, 900, 'done'), rest, `${nameOf(c)} did not come to rest when done`);
  }
});

test('storage and furniture never animate, whatever state they are given', () => {
  for (const [name, extra] of [['storage_cabinet', {}], ['surface', {}], ['fixture', {}], ['upright_door', { holds: true }], ['chest_lid', { holds: true }]]) {
    const model = ARCHETYPES[name](spec(extra), createTweens());
    const first = at(model, 0);
    assert.equal(at(model, 500), first, `${name} ${JSON.stringify(extra)} animated`);
  }
});

test('tick accepts every state without throwing', () => {
  for (const build of Object.values(ARCHETYPES)) {
    const model = build(spec(), createTweens());
    for (const state of ['idle', 'running', 'done']) {
      for (const progress of [null, 0.5]) {
        for (const reduced of [false, true]) assert.doesNotThrow(() => model.tick(Date.now(), state, progress, reduced));
      }
    }
  }
});
