import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, cleanLabName, readName, rememberName, recentLabs, rememberLab, draftKeys, clearDraftKeys } from '../src/ui/settings.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const brokenStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
const lab = (i) => ({ id: `id${i}`, name: `Lab ${i}`, url: `https://script.google.com/macros/s/id${i}/exec`, key: `key${i}key${i}` });

test('cleanName tidies spacing, caps at 40 characters and may be empty', () => {
  assert.equal(cleanName('  Sam   Lee '), 'Sam Lee');
  assert.equal(cleanName(''), '');
  assert.equal(cleanName('   '), '');
  assert.equal(cleanName(undefined), '');
  assert.equal(cleanName('x'.repeat(100)).length, 40);
  assert.equal(cleanName('<b>Sam</b>'), '<b>Sam</b>'); // drawn as text, never as HTML
});

test('cleanLabName trims, collapses spaces, caps at 80, and never returns an empty name', () => {
  assert.equal(cleanLabName('  Smith   Lab '), 'Smith Lab');
  assert.equal(cleanLabName(''), 'My lab');
  assert.equal(cleanLabName('   '), 'My lab');
  assert.equal(cleanLabName(undefined), 'My lab');
  assert.equal(cleanLabName('x'.repeat(300)).length, 80);
});

test('the person’s name is remembered on the device, and blocked storage does not break anything', () => {
  const s = memStorage();
  assert.equal(readName(s), '');
  rememberName(s, '  Sam   Lee ');
  assert.equal(readName(s), 'Sam Lee');
  assert.equal(readName(brokenStorage), '');
  assert.doesNotThrow(() => rememberName(brokenStorage, 'Sam'));
});

test('recent labs: newest first, de-duplicated, capped at 10, junk and entries without a valid address dropped', () => {
  const s = memStorage();
  for (let i = 0; i < 12; i++) rememberLab(s, lab(i));
  const list = recentLabs(s);
  assert.equal(list.length, 10);
  assert.equal(list[0].id, 'id11');
  rememberLab(s, { ...lab(5), name: 'Renamed' });
  const after = recentLabs(s);
  assert.equal(after.length, 10);
  assert.deepEqual([after[0].id, after[0].name], ['id5', 'Renamed']);
  assert.equal(after.filter((x) => x.id === 'id5').length, 1);

  const messy = memStorage();
  messy.setItem('labelmylab-labs', JSON.stringify([lab(1), { id: 'x' }, { id: 'y', url: 'https://evil.example/macros/s/y/exec', key: 'abcdefgh' }, null, 'str', { ...lab(2), key: '' }]));
  assert.deepEqual(recentLabs(messy).map((x) => x.id), ['id1']);
  messy.setItem('labelmylab-labs', '{not json');
  assert.deepEqual(recentLabs(messy), []);
  assert.deepEqual(recentLabs(brokenStorage), []);
  assert.doesNotThrow(() => rememberLab(brokenStorage, lab(1)));
});

test('the keys for a lab being set up are kept between reloads until the lab is created', () => {
  const s = memStorage();
  const first = draftKeys(s);
  assert.match(first.edit, /^[0-9a-f]{32}$/);
  assert.deepEqual(draftKeys(s), first);
  clearDraftKeys(s);
  assert.notDeepEqual(draftKeys(s), first);
  assert.equal(typeof draftKeys(brokenStorage).edit, 'string'); // still gives usable keys
  assert.doesNotThrow(() => clearDraftKeys(brokenStorage));
});

test('opening a view-only link never replaces the edit key already saved for that lab', () => {
  const s = memStorage();
  rememberLab(s, lab(1)); // saved with the edit key
  rememberLab(s, { ...lab(1), key: 'viewkeyviewkey' }, { readonly: true });
  assert.equal(recentLabs(s)[0].key, lab(1).key);
  rememberLab(s, { ...lab(2), key: 'viewkeyviewkey' }, { readonly: true }); // a lab seen only through a view link is still remembered
  assert.deepEqual(recentLabs(s).map((x) => [x.id, x.key]), [['id2', 'viewkeyviewkey'], ['id1', lab(1).key]]);
  rememberLab(s, { ...lab(1), name: 'Renamed' }); // an editor opening it again updates it as before
  assert.equal(recentLabs(s)[0].name, 'Renamed');
});
