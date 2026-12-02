import test from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, ARCHETYPE_NAMES, resolveKind } from '../src/catalog/catalog.js';

test('a catalog slug resolves to its entry', () => {
  const k = resolveKind({ kind: 'freezer_upright_m80' });
  assert.equal(k.archetype, 'upright_door');
  assert.equal(k.tempC, -80);
  assert.equal(k.holds, true);
  assert.equal(k.slug, 'freezer_upright_m80');
});

test('row size and colour override the catalog; blank or invalid overrides are ignored', () => {
  const base = resolveKind({ kind: 'freezer_upright_m80' });
  const k = resolveKind({ kind: 'freezer_upright_m80', w: 1.2, d: null, h: '', color: '#ff0000' });
  assert.equal(k.w, 1.2);
  assert.equal(k.d, base.d);
  assert.equal(k.h, base.h);
  assert.equal(k.color, '#ff0000');
  assert.equal(resolveKind({ kind: 'freezer_upright_m80', w: -3 }).w, base.w);
  assert.equal(resolveKind({ kind: 'freezer_upright_m80', w: NaN }).w, base.w);
});

test('an unknown slug becomes a labelled generic box, never an error', () => {
  const k = resolveKind({ kind: 'banana', name: 'Mystery' });
  assert.equal(k.archetype, 'custom');
  assert.equal(k.slug, 'banana');
  assert.deepEqual([k.w, k.d, k.h], [0.8, 0.8, 1]);
  assert.equal(resolveKind({}).archetype, 'custom');
});

test('custom reads its archetype from the row when valid', () => {
  assert.equal(resolveKind({ kind: 'custom', archetype: 'bench_door' }).archetype, 'bench_door');
  assert.equal(resolveKind({ kind: 'custom', archetype: 'nonsense' }).archetype, 'custom');
  assert.equal(resolveKind({ kind: 'custom', archetype: '' }).archetype, 'custom');
});

test('storage does not run; instruments and devices do', () => {
  assert.equal(resolveKind({ kind: 'freezer_upright_m80' }).runs, false);
  assert.equal(resolveKind({ kind: 'bench' }).runs, false);
  assert.equal(resolveKind({ kind: 'microwave' }).runs, true);
  assert.equal(resolveKind({ kind: 'banana' }).runs, true); // an unknown thing might be an instrument
  assert.equal(resolveKind({ kind: 'custom', archetype: 'surface' }).runs, false);
  assert.equal(resolveKind({ kind: 'custom', archetype: 'storage_cabinet' }).runs, false);
  assert.equal(resolveKind({ kind: 'custom', archetype: 'instrument' }).runs, true);
});

const CATEGORIES = [
  'Cold & cryo storage', 'Heating & incubation', 'Centrifuges & mixing', 'Safety & airflow', 'Molecular biology & analysis',
  'Microscopy & cytometry', 'High-end instruments', 'Measurement', 'Utilities', 'Furniture & fixtures',
];
const MUST_HAVE = [
  'freezer_upright_m80', 'freezer_chest_m80', 'freezer_m20', 'fridge_4', 'microwave', 'autoclave', 'centrifuge_benchtop',
  'ultracentrifuge', 'biosafety_cabinet', 'fume_hood', 'thermocycler', 'plate_reader', 'flow_cytometer', 'sequencer', 'hplc',
  'microscope_confocal', 'water_bath', 'ln2_dewar', 'bench', 'sink', 'flammable_safe_fridge', 'flammables_cabinet',
  'chemical_storage_cabinet', 'custom',
];

test('the catalog covers all the equipment the design lists', () => {
  const entries = Object.entries(CATALOG);
  assert.ok(entries.length >= 75, `only ${entries.length} entries`);
  for (const slug of MUST_HAVE) assert.ok(CATALOG[slug], `missing ${slug}`);
  for (const cat of CATEGORIES) {
    assert.ok(entries.filter(([, e]) => e.category === cat).length >= 3, `${cat} has fewer than 3 entries`);
  }
  assert.deepEqual([...new Set(entries.map(([, e]) => e.category))].filter((c) => !CATEGORIES.includes(c)), ['Custom']);
});

test('storage can show slots only where a model can draw them, and storage never runs', () => {
  for (const [slug, e] of Object.entries(CATALOG)) {
    if (e.holds) {
      assert.ok(['upright_door', 'chest_lid', 'storage_cabinet'].includes(e.archetype), `${slug} holds contents but is drawn as ${e.archetype}`);
      assert.equal(resolveKind({ kind: slug }).runs, false, `${slug} is storage so it must not run`);
    }
    if (['surface', 'fixture'].includes(e.archetype)) assert.equal(e.holds, false, slug);
  }
});

test('instrument details are ones the models know', () => {
  const known = ['scan', 'trace', 'spectrum', 'laser', 'stage', 'arm', 'flash', 'tray', 'door'];
  for (const [slug, e] of Object.entries(CATALOG)) {
    if (e.detail) {
      assert.equal(e.archetype, 'instrument', `${slug} has a detail but is not an instrument`);
      assert.ok(known.includes(e.detail), `${slug}: ${e.detail}`);
    }
  }
  assert.equal(CATALOG.sequencer.detail, 'scan');
  assert.equal(CATALOG.hplc.detail, 'trace');
  assert.equal(CATALOG.flow_cytometer.detail, 'laser');
  assert.equal(CATALOG.microscope_confocal.detail, 'stage');
  assert.equal(CATALOG.liquid_handler.detail, 'arm');
  assert.equal(CATALOG.plate_reader.detail, 'tray');
});

test('every catalog entry is well formed', () => {
  assert.equal(ARCHETYPE_NAMES.length, 10);
  for (const [slug, e] of Object.entries(CATALOG)) {
    assert.match(slug, /^[a-z0-9]+(_[a-z0-9]+)*$/, slug);
    assert.ok(ARCHETYPE_NAMES.includes(e.archetype), `${slug} archetype`);
    assert.ok(e.w > 0 && e.d > 0 && e.h > 0, `${slug} size`);
    assert.equal(typeof e.holds, 'boolean', `${slug} holds`);
    assert.ok(e.name && e.category, `${slug} name/category`);
  }
});
