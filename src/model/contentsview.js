// What the side panel shows for a piece of equipment: everything stored in it as a nested list, with plain-words flags.
// Pure functions over the store index; no DOM.
import { childrenOf } from './store.js';
import { expiryStatus, formatQty, stockStatus } from './inventory.js';

/**
 * Everything stored in `equipmentId`: [{ row, isItem, items, kids }], where `items` is how many items are in or under it.
 * Racks come first in the list; older drawers and boxes are shown as groups too. Deleted rows are already left out.
 */
export function contentsTree(ix, equipmentId) {
  const seen = new Set(); // rows that point at each other in a loop are never reached from the equipment, but be safe
  const build = (row) => {
    seen.add(row.id);
    const kids = row.type === 'item' ? [] : childrenOf(ix, { kind: 'content', id: row.id }).filter((k) => !seen.has(k.id)).map(build);
    const items = row.type === 'item' ? 1 : kids.reduce((n, k) => n + k.items, 0);
    return { row, isItem: row.type === 'item', items, kids };
  };
  return childrenOf(ix, { kind: 'equipment', id: equipmentId }).map(build);
}

/** What is wrong with an item, in words: [{ text, level: 'bad' | 'warn' }]. */
export function itemFlags(item, nowMs) {
  const flags = [];
  const stock = stockStatus(item);
  if (stock === 'out') flags.push({ text: 'out of stock', level: 'bad' });
  else if (stock === 'low') flags.push({ text: 'low', level: 'warn' });
  const expiry = expiryStatus(item, nowMs);
  if (expiry === 'expired') flags.push({ text: 'expired', level: 'bad' });
  else if (expiry === 'soon') flags.push({ text: 'expires soon', level: 'warn' });
  return flags;
}

export const quantityText = (item) => (item.quantity == null ? '' : formatQty(item.quantity, item.unit));
