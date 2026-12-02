// Small modals that resolve a promise: ask for a name, a room size, or a choice. Built on the same overlay card as
// the first-run screen; Escape or the Cancel button resolves null.
import { el } from './dom.js';

function modal(title, body, actions) {
  return new Promise((resolve) => {
    const done = (value) => { overlay.remove(); window.removeEventListener('keydown', onKey, true); resolve(value); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    const overlay = el('div', { class: 'overlay' }, el('div', { class: 'card' }, el('h1', {}, title), body, el('div', { class: 'dialogactions' }, actions(done))));
    window.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    overlay.querySelector('input')?.focus();
  });
}

/** Resolves the trimmed text, or null if cancelled or left empty. */
export function askText(title, value = '') {
  const input = el('input', { value, placeholder: 'Name' });
  return modal(title, input, (done) => {
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value.trim() || null); });
    return [
      el('button', { class: 'btn primary', type: 'button', onclick: () => done(input.value.trim() || null) }, 'OK'),
      el('button', { class: 'btn', type: 'button', onclick: () => done(null) }, 'Cancel'),
    ];
  });
}

/** Resolves { w, d } in metres (as typed; the caller snaps it), or null. */
export function askSize(title, w = 6, d = 4) {
  const iw = el('input', { type: 'number', min: '1', step: '0.25', value: w });
  const id = el('input', { type: 'number', min: '1', step: '0.25', value: d });
  return modal(title, el('div', {}, el('label', { class: 'field' }, el('span', {}, 'Width (m)'), iw), el('label', { class: 'field' }, el('span', {}, 'Depth (m)'), id)), (done) => [
    el('button', { class: 'btn primary', type: 'button', onclick: () => done({ w: Number(iw.value), d: Number(id.value) }) }, 'OK'),
    el('button', { class: 'btn', type: 'button', onclick: () => done(null) }, 'Cancel'),
  ]);
}

/** A custom equipment type: resolves { name, archetype, w, d, h, color } or null. */
export function askCustom(archetypes) {
  const name = el('input', { placeholder: 'Name, e.g. Western blot rig' });
  const kind = el('select', {}, archetypes.map((a) => el('option', { value: a }, a.replace(/_/g, ' '))));
  const num = (value) => el('input', { type: 'number', min: '0.05', step: '0.05', value });
  const [w, d, h] = [num(0.8), num(0.8), num(1)];
  const color = el('input', { type: 'color', value: '#b9c3cc' });
  const field = (label, input) => el('label', { class: 'field' }, el('span', {}, label), input);
  return modal('Custom equipment', el('div', {}, field('Name', name), field('Looks like', kind), field('Width (m)', w), field('Depth (m)', d), field('Height (m)', h), field('Colour', color)), (done) => [
    el('button', {
      class: 'btn primary', type: 'button',
      onclick: () => {
        const sizes = [Number(w.value), Number(d.value), Number(h.value)];
        if (!name.value.trim() || sizes.some((v) => !(v > 0))) return; // keep the dialog open until it is complete
        done({ name: name.value.trim(), archetype: kind.value, w: sizes[0], d: sizes[1], h: sizes[2], color: color.value });
      },
    }, 'Place it'),
    el('button', { class: 'btn', type: 'button', onclick: () => done(null) }, 'Cancel'),
  ]);
}

/** Resolves the index of the chosen option, or null if cancelled. */
export function askChoice(title, message, options) {
  return modal(title, el('p', {}, message), (done) => [
    ...options.map((label, i) => el('button', { class: 'btn', type: 'button', onclick: () => done(i) }, label)),
    el('button', { class: 'btn', type: 'button', onclick: () => done(null) }, 'Cancel'),
  ]);
}
