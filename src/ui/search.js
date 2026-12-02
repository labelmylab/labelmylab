// Search box: finds buildings, floors, rooms, equipment and everything stored in them, with the full path and, for items,
// how much there is (and the total of the same chemical across the lab). Press "/" to focus it; Enter opens the first result.
import { el } from './dom.js';
import { buildIndex, getRow, search } from '../model/store.js';
import { formatQty, totals } from '../model/inventory.js';

export function mountSearch(root, { sync, onGo }) {
  const input = el('input', { class: 'searchinput', type: 'search', placeholder: 'Search (press /)', autocomplete: 'off' });
  const results = el('div', { class: 'results', hidden: true });
  const box = el('div', { class: 'searchbox' }, input, results);
  root.append(box);

  let hits = [];
  const close = () => { results.hidden = true; };
  function run() {
    const ix = buildIndex(sync.getData());
    hits = search(ix, input.value, 12);
    results.hidden = !input.value.trim();
    const sums = totals(ix, input.value).slice(0, 2).map((t) =>
      el('p', { class: 'totalline' }, `${t.name}: ${formatQty(t.total, t.unit)} in ${t.count} item${t.count === 1 ? '' : 's'}${t.rooms > 1 ? ` across ${t.rooms} rooms` : ''}`));
    const rows = hits.map((h) => {
      const row = getRow(ix, h.ref);
      const qty = row?.type === 'item' && row.quantity != null ? formatQty(row.quantity, row.unit) : '';
      return el('button', { class: 'hit', type: 'button', onclick: () => open(h) },
        el('strong', {}, h.path.at(-1), qty ? el('em', {}, ` · ${qty}`) : null), el('span', {}, h.path.slice(0, -1).join(' › ')));
    });
    results.replaceChildren(...sums, ...(rows.length ? rows : [el('p', { class: 'muted' }, 'Nothing found.')]));
  }
  function open(hit) {
    close();
    input.value = '';
    input.blur();
    onGo(hit);
  }

  input.addEventListener('input', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && hits[0]) open(hits[0]);
    else if (e.key === 'Escape') { input.value = ''; close(); input.blur(); }
  });
  const onKey = (e) => {
    if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) { e.preventDefault(); input.focus(); }
  };
  window.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) close(); });

  return { close: () => { window.removeEventListener('keydown', onKey); box.remove(); } };
}
