// Which contents are the physical "slots" (drawers/shelves) of a piece of equipment, what boxes and items sit in
// them, and how boxes pack into a drawer. Pure; the scene uses it to decide what slides out and what shows.
import { childrenOf, getRow } from './store.js';

const SLOT_TYPES = new Set(['drawer', 'shelf']);
const content = (id) => ({ kind: 'content', id });

/** Slots in order. A rack or shelf at the root is flattened into its drawers/shelves; one with none is itself a slot. */
export function containerSlots(ix, equipmentId) {
  const out = [];
  for (const top of childrenOf(ix, { kind: 'equipment', id: equipmentId })) {
    if (top.type === 'drawer') out.push(top.id);
    else if (top.type === 'rack' || top.type === 'shelf') {
      const inner = childrenOf(ix, content(top.id)).filter((c) => SLOT_TYPES.has(c.type));
      if (inner.length) out.push(...inner.map((c) => c.id));
      else out.push(top.id);
    }
  }
  return out;
}

export const boxesIn = (ix, contentId) => childrenOf(ix, content(contentId)).filter((c) => c.type === 'box');
export const itemsIn = (ix, contentId) => childrenOf(ix, content(contentId)).filter((c) => c.type === 'item');

/** The slot a drawer, box or item lives in (a slot is its own slot), or null. Loop-safe. */
export function slotOfContent(ix, contentId) {
  let cur = getRow(ix, content(contentId));
  if (!cur) return null;
  const slots = new Set(containerSlots(ix, cur.equipment_id));
  const seen = new Set();
  while (cur && !seen.has(cur.id)) {
    if (slots.has(cur.id)) return cur.id;
    seen.add(cur.id);
    cur = cur.parent_id ? getRow(ix, content(cur.parent_id)) : null;
  }
  return null;
}

/** A box's grid as { cols, rows }: "9x9" is nine columns by nine rows (letters A.. down the rows, numbers 1.. across). */
export function parseGrid(grid) {
  const m = /^(\d{1,2})x(\d{1,2})$/.exec(String(grid ?? '').trim());
  return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? { cols: Number(m[1]), rows: Number(m[2]) } : { cols: 9, rows: 9 };
}

/** 'B3' on a 9x9 grid is { col: 2, row: 1 }; null when the slot is blank, malformed or outside the grid. */
export function slotToXY(slot, grid) {
  const { cols, rows } = parseGrid(grid);
  const m = /^([A-Za-z])(\d{1,2})$/.exec(String(slot ?? '').trim());
  if (!m) return null;
  const row = m[1].toUpperCase().charCodeAt(0) - 65;
  const col = Number(m[2]) - 1;
  return row >= 0 && row < rows && col >= 0 && col < cols ? { col, row } : null;
}

const slotName = (row, col) => `${String.fromCharCode(65 + row)}${col + 1}`;

/**
 * Where each item sits in its box: Map(id -> 'A1'...). Valid, unique slots are kept; everything else (blank, outside the
 * grid, or a duplicate) takes the next free slot row by row; items that do not fit get null.
 */
export function assignSlots(items, grid = '9x9') {
  const { cols, rows } = parseGrid(grid);
  const taken = new Set();
  const out = new Map();
  for (const it of items) {
    const xy = slotToXY(it.slot, grid);
    const name = xy && slotName(xy.row, xy.col);
    if (name && !taken.has(name)) { taken.add(name); out.set(it.id, name); }
  }
  let r = 0;
  let c = 0;
  const next = () => {
    while (r < rows) {
      const name = slotName(r, c);
      if (++c >= cols) { c = 0; r++; }
      if (!taken.has(name)) { taken.add(name); return name; }
    }
    return null;
  };
  for (const it of items) if (!out.has(it.id)) out.set(it.id, next());
  return out;
}

/** Row-by-row positions (centred on the drawer, back-left first) for `count` boxes; the rest are reported as overflow. */
export function boxLayout(count, innerW, innerD, { w = 0.13, d = 0.13, gap = 0.01 } = {}) {
  const cols = Math.max(1, Math.floor((innerW + gap) / (w + gap)));
  const rows = Math.max(1, Math.floor((innerD + gap) / (d + gap)));
  const shown = Math.min(count, cols * rows);
  const positions = [];
  for (let i = 0; i < shown; i++) {
    positions.push({
      x: -innerW / 2 + w / 2 + (i % cols) * (w + gap),
      z: -innerD / 2 + d / 2 + Math.floor(i / cols) * (d + gap),
    });
  }
  return { positions, overflow: count - shown };
}
