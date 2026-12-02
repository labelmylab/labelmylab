// Development gallery (?gallery=1): one machine per archetype, each with Open and Run toggles, so every model and
// animation can be seen without needing sheet data. Not part of the normal app.
import * as THREE from 'three';
import { ARCHETYPES } from './scene/archetypes/index.js';
import { CATALOG } from './catalog/catalog.js';
import { labelSprite } from './scene/labels.js';
import { makeFloor } from './scene/stage.js';
import { fitZoom } from './scene/levels.js';
import { el } from './ui/dom.js';

const COLORS = ['#f1f4f7', '#dfe7ee', '#e9e4da', '#d9e6e1', '#e4dfee'];
const INSTRUMENT = { w: 0.8, d: 0.6, h: 0.8 };
const ITEMS = [
  ['upright_door', { w: 0.8, d: 0.8, h: 1.9, holds: true, slots: 4 }],
  ['upright_door', { w: 0.8, d: 0.8, h: 1.1, tempC: 37, title: 'upright_door (incubator)' }],
  ['chest_lid', { w: 1.3, d: 0.7, h: 0.85, holds: true, slots: 3 }],
  ['chest_lid', { w: 1.1, d: 0.6, h: 0.5, title: 'chest_lid (water bath)' }],
  ['bench_door', { w: 0.6, d: 0.45, h: 0.35 }],
  ['bench_lid', { w: 0.6, d: 0.5, h: 0.38 }],
  ['hood', { w: 1.3, d: 0.8, h: 1.7 }],
  ...['tray', 'door', undefined, 'scan', 'trace', 'spectrum', 'laser', 'stage', 'arm', 'flash'].map((detail) => ['instrument', { ...INSTRUMENT, detail }]),
  ['surface', { w: 1.2, d: 0.6, h: 0.9 }],
  ['storage_cabinet', { w: 0.9, d: 0.5, h: 1.8, holds: true, slots: 3 }],
  ['fixture', { w: 0.8, d: 0.5, h: 0.9 }],
  ['custom', { w: 0.8, d: 0.8, h: 1 }],
];

/** mode 'catalog' shows every catalog item (?gallery=catalog); anything else shows one model per archetype and detail. */
export function gallery(stage, root, mode = 'archetypes') {
  const catalog = mode === 'catalog';
  const items = catalog
    ? Object.entries(CATALOG).map(([slug, e]) => [e.archetype, { ...e, kind: slug, title: `${e.name}${e.holds ? ' (storage)' : ''}`, slots: 4 }])
    : ITEMS;
  const cols = catalog ? 10 : 4;
  const gap = catalog ? 3.4 : 2.6;
  const rows = Math.ceil(items.length / cols);
  const floor = makeFloor(cols * gap, rows * gap);
  stage.root.add(floor);
  const entries = items.map(([name, extra], i) => {
    const spec = { color: COLORS[i % COLORS.length], name, kind: name, tempC: null, holds: false, slots: 4, ...extra };
    const model = ARCHETYPES[name](spec, stage.tweens);
    const title = extra.title ?? (extra.detail ? `${name} (${extra.detail})` : name);
    const holder = new THREE.Group();
    holder.position.set((i % cols) * gap + gap / 2, 0, Math.floor(i / cols) * gap + gap / 2);
    holder.add(model.group);
    const label = labelSprite([title]);
    label.sprite.position.set(0, spec.h + 0.35, 0);
    holder.add(label.sprite);
    stage.root.add(holder);
    return { title, model, open: false, running: false, started: 0 };
  });
  stage.glideTo({ cx: (cols * gap) / 2, cz: (rows * gap) / 2, zoom: fitZoom(cols * gap, rows * gap, 1.5, stage.aspect()) }, 0);

  stage.onFrame((dt, now) => {
    let busy = false;
    for (const e of entries) {
      e.model.tick(now, e.running ? 'running' : 'idle', e.running ? ((now - e.started) % 20000) / 20000 : null, stage.reduced());
      busy = busy || e.running;
    }
    return busy;
  });

  const rowsUi = entries.map((e) => {
    const open = el('button', { class: 'btn', type: 'button' }, 'Open');
    const run = el('button', { class: 'btn', type: 'button' }, 'Run');
    open.addEventListener('click', async () => {
      e.open = !e.open;
      open.textContent = e.open ? 'Close' : 'Open';
      await e.model.setOpen(e.open);
      if (e.model.focus && e.model.slotGroup?.(0)) await e.model.focus(e.open ? 0 : null);
    });
    run.addEventListener('click', () => {
      e.running = !e.running;
      e.started = performance.now();
      run.textContent = e.running ? 'Stop' : 'Run';
    });
    return el('div', { class: 'galleryrow' }, el('span', {}, e.title), open, run);
  });
  const reduced = el('label', {}, el('input', { type: 'checkbox', onchange: (ev) => stage.setReducedMotion(ev.target.checked) }), ' reduced motion');
  root.append(el('div', { class: 'gallerypanel' }, el('strong', {}, 'Gallery'), reduced, ...rowsUi));
  window.__labelmylab.gallery = entries;
}
