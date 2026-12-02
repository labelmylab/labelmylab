// A full-screen page over the scene (Inventory, Attention, Storage, Usage): a title, a Close button, Esc to close, and a
// body the caller fills. onClose(fn) registers clean-up (such as unsubscribing from sync).
import { el } from './dom.js';

export function openPage(title) {
  const cleanups = [];
  const body = el('div', { class: 'pagebody' });
  const close = () => {
    wrap.remove();
    window.removeEventListener('keydown', onKey, true);
    cleanups.forEach((fn) => fn());
  };
  const onKey = (e) => {
    if (e.key !== 'Escape' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    e.stopPropagation();
    close();
  };
  const wrap = el('div', { class: 'pagewrap' },
    el('div', { class: 'pagehead' }, el('h1', {}, title), el('button', { class: 'btn', type: 'button', onclick: close }, 'Close')),
    body);
  window.addEventListener('keydown', onKey, true);
  document.body.append(wrap);
  return { body, close, onClose: (fn) => cleanups.push(fn) };
}
