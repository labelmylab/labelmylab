// One piece of equipment in the scene: the archetype model, its label, its place on the floor, open/close,
// hover, and the tick that drives run animations. Position is x/z (centre of footprint, metres) and rot
// (degrees, clockwise seen from above; rot 0 faces +z, toward the viewer at yaw 0).
import * as THREE from 'three';
import { resolveKind } from '../catalog/catalog.js';
import { ARCHETYPES } from './archetypes/index.js';
import { effectiveStatus, progress, remainingMs, formatCountdown } from '../model/status.js';
import { labelSprite } from './labels.js';
import { makeAvatar, makeStatusRing } from './badges.js';
import { disposeTree, setOutline, tintOutline, wave } from './parts.js';

const GHOST = { valid: 0x2e9d5b, invalid: 0xd64545 };

const rad = (d) => (d * Math.PI) / 180;
const modelKey = (r) => [r.kind, r.archetype, r.w, r.d, r.h, r.color].join('|');

function labelLines(row, kind) {
  const temp = Number.isFinite(row.temp_c) ? row.temp_c : kind.tempC;
  return [row.name || kind.name, temp == null ? '' : `${temp} °C`];
}

/** `slots` = how many drawers/shelves the contents data says this equipment has (the model draws that many). */
export function buildEquipment(row, tweens, slots = 4) {
  let current = row;
  const kind = resolveKind(row);
  const build = ARCHETYPES[kind.archetype] ?? ARCHETYPES.custom;
  const model = build({ ...kind, kind: kind.slug, name: row.name || kind.name, slots }, tweens);

  const group = new THREE.Group();
  group.userData.equipmentId = row.id;
  const body = new THREE.Group();
  body.add(model.group);
  group.add(body);
  const label = labelSprite(labelLines(row, kind));
  label.sprite.position.set(0, kind.h + 0.3, 0);
  group.add(label.sprite);
  // run furniture: only equipment that runs (instruments and devices) gets a time-left ring and a "who" bubble
  const ring = kind.runs ? makeStatusRing(Math.hypot(kind.w, kind.d) / 2 + 0.12) : null;
  if (ring) group.add(ring.object);
  let avatar = null;
  let labelKey = ''; // what the label currently says, so it is only redrawn when the text changes
  let warning = null; // an amber "unsafe storage" marker above the label while a storage rule is broken
  let warningText = '';

  const spot = (r) => ({ x: Number(r.x) || 0, z: Number(r.z) || 0, rot: Number(r.rot) || 0 });
  const put = ({ x, z, rot }) => {
    group.position.set(x, 0, z);
    group.rotation.y = -rad(rot);
  };
  put(spot(row));

  let open = false;
  let hovered = false;
  let preview = null; // where the user is dragging it to, before anything is written

  return {
    id: row.id,
    group,
    isOpen: () => open,
    slots,
    height: kind.h,
    sameModel: (r, s = slots) => s === slots && modelKey(r) === modelKey(current),
    slotGroup: (i) => model.slotGroup?.(i) ?? null,
    slotInfo: model.slotInfo ?? null,

    async setOpen(next) {
      open = next;
      await model.setOpen(next);
    },
    focus: (slot) => model.focus?.(slot) ?? Promise.resolve(),

    /** Take a new row for the same model: glide to its position (instantly under reduced motion) and refresh the label. */
    setRow(next) {
      const from = preview ?? spot(current);
      preview = null;
      const to = spot(next);
      current = next;
      labelKey = ''; // the next tick redraws the label with the new name/temperature
      if (from.x === to.x && from.z === to.z && from.rot === to.rot) return Promise.resolve();
      const turn = ((to.rot - from.rot + 540) % 360) - 180; // shortest way round
      return tweens.add({
        duration: 600, from: 0, to: 1,
        onUpdate: (t) => put({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, rot: from.rot + turn * t }),
      });
    },

    /** Show (message) or clear (null) the unsafe-storage marker. */
    setWarning(message) {
      if ((message ?? '') === warningText) return;
      warningText = message ?? '';
      if (warning) { disposeTree(warning); warning = null; }
      if (!warningText) return;
      const l = labelSprite(['⚠ unsafe storage']);
      l.sprite.scale.multiplyScalar(0.6);
      l.sprite.position.set(0, kind.h + 0.62, 0);
      l.sprite.userData.message = warningText;
      warning = l.sprite;
      group.add(warning);
    },

    size: { w: kind.w, d: kind.d },
    /** Footprint on the floor as the layout code sees it. */
    box: () => ({ ...spot(current), w: kind.w, d: kind.d }),

    /** Show the equipment somewhere else without writing anything (dragging / placing). */
    previewAt(s) {
      preview = { x: s.x, z: s.z, rot: s.rot ?? 0 };
      put(preview);
    },
    /** Put it back where the sheet says it is. */
    reset() {
      preview = null;
      put(spot(current));
      this.setGhost(null);
    },
    /** 'valid' (green), 'invalid' (red) or null: tint the outline and body while dragging or placing. */
    setGhost(state) {
      const hex = state ? GHOST[state] : null;
      tintOutline(group, hex);
      group.traverse((o) => {
        if (o.isMesh && o.material?.emissive) {
          o.material.emissive.setHex(hex ?? 0x000000);
          o.material.emissiveIntensity = hex ? 0.35 : 1;
        }
      });
    },
    /** Squash-and-pop when something has just been placed. */
    pop() {
      return tweens.add({
        duration: 240, from: 0, to: 1,
        onUpdate: (t) => {
          const sy = 0.7 + 0.3 * t + 0.12 * Math.sin(Math.PI * t);
          group.scale.set(1 + (1 - sy) * 0.5, sy, 1 + (1 - sy) * 0.5);
        },
      });
    },

    setHover(on) {
      if (on === hovered) return;
      hovered = on;
      setOutline(group, on);
      body.position.y = on ? 0.03 : 0;
    },

    /** Drives run animations. Returns true while something is animating so the stage keeps drawing at full rate. */
    tick(frameMs, reduced) {
      // frameMs is the browser's animation clock (ms since the page loaded): fine for waves, wrong for deciding whether a
      // run has ended. Run status, progress and the countdown use the real time.
      const nowMs = Date.now();
      const state = kind.runs ? effectiveStatus(current, nowMs) : 'idle'; // storage is simply on; it never runs
      const fraction = progress(current, nowMs);
      model.tick(frameMs, state, fraction, reduced);
      ring?.update(state, fraction, reduced, frameMs);

      // the label gains a live time-left line while running, and "✓ done" when the run has ended
      const extra = state === 'running' ? formatCountdown(remainingMs(current, nowMs)) : state === 'done' ? '✓ done' : '';
      const lines = [...labelLines(current, kind), extra];
      const key = lines.join('|');
      if (key !== labelKey) { labelKey = key; label.setLines(lines); }

      // who started it: a floating bubble while it runs
      const who = state === 'running' ? current.run_user || '' : '';
      if (who !== (avatar?.userData.user ?? '')) {
        if (avatar) disposeTree(avatar);
        avatar = who ? makeAvatar(who) : null;
        if (avatar) group.add(avatar);
      }
      if (avatar) avatar.position.set(0, kind.h + 0.8 + (reduced ? 0 : wave(frameMs, 0.8, 0.03)), 0);
      return state !== 'idle';
    },

    dispose: () => disposeTree(group),
  };
}
