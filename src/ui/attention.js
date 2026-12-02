// The Attention button and page: what needs a look right now. A badge on the button counts the problems; the page lists
// them by kind (expired, expiring soon, low, out of stock, unsafe storage, unplaced) and a click jumps to the thing.
import { el } from './dom.js';
import { openPage } from './page.js';
import { breadcrumb, buildIndex, getRow, locate } from '../model/store.js';
import { attention, formatQty } from '../model/inventory.js';

const where = (ix, ref) => breadcrumb(ix, ref).slice(1, -1).map((n) => n.name).join(' › ');
const nameOf = (ix, ref) => { const r = getRow(ix, ref); return r?.label || r?.name || ref.id; };

export function mountAttention(root, { sync, onGo }) {
  const count = el('span', { class: 'count' });
  const button = el('button', { class: 'btn', type: 'button', onclick: open }, 'Attention ', count);
  root.append(button);

  const total = (a) => ['expired', 'soon', 'low', 'out', 'warnings', 'orphans'].reduce((n, k) => n + a[k].length, 0);
  const paint = () => {
    const n = total(attention(buildIndex(sync.getData()), Date.now()));
    count.textContent = n;
    button.classList.toggle('warn', n > 0);
  };
  const off = sync.subscribe(paint);
  paint();

  function open() {
    const page = openPage('Attention');
    const draw = () => {
      const ix = buildIndex(sync.getData());
      const a = attention(ix, Date.now());
      const itemRow = (ref) => {
        const it = getRow(ix, ref);
        return el('div', { class: 'attrow', onclick: () => { page.close(); onGo(locate(ix, ref)); } },
          el('strong', {}, it.label), el('span', {}, formatQty(it.quantity, it.unit)), el('span', { class: 'muted' }, where(ix, ref)));
      };
      const group = (title, rows) => (rows.length ? el('section', {}, el('h2', {}, `${title} (${rows.length})`), ...rows) : null);
      const sections = [
        group('Expired', a.expired.map(itemRow)),
        group('Expiring within 30 days', a.soon.map(itemRow)),
        group('Out of stock', a.out.map(itemRow)),
        group('Low stock', a.low.map(itemRow)),
        group('Storage warnings', a.warnings.map((w) => el('div', { class: 'attrow', onclick: () => { page.close(); onGo(locate(ix, w.ref)); } }, el('span', {}, w.message)))),
        group('Unplaced (use the ⚠ button at the top to fix these)', a.orphans.map((ref) => el('div', { class: 'attrow' }, el('strong', {}, nameOf(ix, ref)), el('span', { class: 'muted' }, ref.kind)))),
      ].filter(Boolean);
      page.body.replaceChildren(...(sections.length ? sections : [el('p', { class: 'muted' }, 'Nothing needs attention. Everything is in date, in stock and stored safely.')]));
    };
    page.onClose(sync.subscribe(draw));
    draw();
  }

  return { close() { off(); button.remove(); } };
}
