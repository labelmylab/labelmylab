// A short message at the bottom of the screen ("Priya changed this a moment ago").
import { el } from './dom.js';

export function toast(message, ms = 4000) {
  const t = el('div', { class: 'toast', role: 'status' }, message);
  document.body.append(t);
  setTimeout(() => t.remove(), ms);
}
