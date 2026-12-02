import test from 'node:test';
import assert from 'node:assert/strict';
import { createRenderGate } from '../src/ui/rendergate.js';
import { saveNote } from '../src/ui/savenote.js';

const gate = (state = { typing: false }) => ({ state, g: createRenderGate({ typing: () => state.typing }) });

test('a sync update redraws the panel straight away when nobody is typing, pressing or editing', () => {
  const { g } = gate();
  assert.equal(g.update(), true);
  assert.equal(g.flush(), false); // nothing was waiting
});

test('while someone is typing, an update waits, and is drawn once when they stop', () => {
  const { g, state } = gate({ typing: true });
  assert.equal(g.update(), false);
  assert.equal(g.flush(), false); // still typing
  state.typing = false;
  assert.equal(g.flush(), true);
  assert.equal(g.flush(), false); // only once
});

test('a mouse press holds redraws back so the click lands on the button it started on', () => {
  const { g } = gate();
  g.press();
  assert.equal(g.update(), false);
  assert.equal(g.flush(), false);
  g.release();
  assert.equal(g.flush(), true);
});

test('unsaved edits in a form are never wiped by an update, until the form is saved or closed', () => {
  const { g } = gate();
  g.edit();
  assert.equal(g.update(), false);
  assert.equal(g.flush(), false);
  g.clear(); // saved, cancelled or closed: the panel draws itself from the data again
  assert.equal(g.update(), true);
});

test('clear forgets a waiting update (the panel was just redrawn anyway)', () => {
  const { g, state } = gate({ typing: true });
  g.update();
  state.typing = false;
  g.clear();
  assert.equal(g.flush(), false);
});

test('saveNote: what a person is told after saving', () => {
  assert.equal(saveNote({ ok: true }), 'Saved.');
  assert.equal(saveNote({ ok: false, reason: 'readonly' }), 'This sheet is read-only for you, so nothing was saved.');
  assert.equal(saveNote({ ok: false, reason: 'conflict' }), null); // the sync engine already said who changed it
  assert.match(saveNote({ ok: false, reason: 'network' }), /not saved/i);
  assert.match(saveNote(undefined), /not saved/i);
});
