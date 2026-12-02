// "Stop sharing": how a lab owner takes access back, and a shortcut to give the lab new links. Text only.
import { el } from './dom.js';

const strong = (t) => el('strong', {}, t);

/** onChangeLinks() is called when the owner chooses to give the lab new links; the card closes first. */
export function mountStopSharing(root, { labName, onChangeLinks }) {
  const close = () => wrap.remove();
  const wrap = el('div', { class: 'overlay' }, el('div', { class: 'card wide' },
    el('h1', {}, 'Stop sharing this lab'),
    el('p', {}, `Anyone who has a link to “${labName}” can open it. Your data stays in your Google Sheet either way. Choose how to take access back.`),
    el('h2', {}, 'Turn sharing off for everyone'),
    el('ol', { class: 'steps' },
      el('li', {}, 'Open your lab’s Google Sheet, then ', strong('Extensions → Apps Script'), '.'),
      el('li', {}, 'Press ', strong('Deploy → Manage deployments'), ', click the pencil, set ', strong('Who has access'), ' to ', strong('Only myself'),
        ', set Version to ', strong('New version'), ', and press ', strong('Deploy'), '.'),
      el('li', {}, 'Every link stops working at once, yours too. To share again later, set it back to Anyone the same way.')),
    el('h2', {}, 'Keep sharing, but lock out the old links'),
    el('p', {}, 'Use this when a link was passed on, or someone should no longer have access. The lab gets new keys: every old link stops working, and you send the new links only to the people who should keep access.'),
    el('button', { class: 'btn primary', type: 'button', onclick: () => { close(); onChangeLinks(); } }, 'Change the links…'),
    el('p', { class: 'fine' }, 'Good to know: a link cannot be taken back from just one person, so changing the links affects everyone and you share the new ones again. '
      + 'Someone who already opened the lab keeps what they saw on their own device; that cannot be removed from here.'),
    el('div', { class: 'row' }, el('button', { class: 'btn', type: 'button', onclick: close }, 'Close')),
  ));
  root.append(wrap);
  return { close };
}
