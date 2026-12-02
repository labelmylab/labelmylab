// Start card (your name, open a lab by link, set up a new lab), status bar (sync state, lab links, switch lab), and the
// pure helpers behind them. Lab names and people's names are only ever added as text, never as HTML.
import { el, brand } from './dom.js';
import { parseLabLink, isConnectorUrl, makeKeys, connectorSource } from '../sync/connector.js';

const RECENT_KEY = 'labelmylab-labs';
const NAME_KEY = 'labelmylab-name';
const DRAFT_KEY = 'labelmylab-draft-keys';
const RECENT_MAX = 10;
const NAME_MAX = 40;
const LAB_NAME_MAX = 80;

const tidy = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max).trim();

/** A person's name as typed: tidy spacing, at most 40 characters, may be empty (the card asks for one). */
export const cleanName = (input) => tidy(input, NAME_MAX);

/** A lab name as typed: tidy spacing, at most 80 characters, never empty. */
export const cleanLabName = (input) => tidy(input, LAB_NAME_MAX) || 'My lab';

export function readName(storage) {
  try { return cleanName(storage.getItem(NAME_KEY)); } catch { return ''; }
}
export function rememberName(storage, name) {
  try { storage.setItem(NAME_KEY, cleanName(name)); } catch { /* the name is asked for again next time */ }
}

const validLab = (x) => x && typeof x.id === 'string' && isConnectorUrl(x.url) && typeof x.key === 'string' && x.key !== '';

/** Labs opened on this device, newest first: [{ id, name, url, key }]. */
export function recentLabs(storage) {
  try {
    const list = JSON.parse(storage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(validLab) : [];
  } catch {
    return [];
  }
}

/** Remember a lab, newest first. A view-only link never replaces the edit key already saved for the same lab. */
export function rememberLab(storage, { id, name, url, key }, { readonly = false } = {}) {
  try {
    const all = recentLabs(storage);
    if (readonly && all.some((x) => x.id === id)) return;
    const rest = all.filter((x) => x.id !== id);
    storage.setItem(RECENT_KEY, JSON.stringify([{ id, name, url, key }, ...rest].slice(0, RECENT_MAX)));
  } catch { /* forgetting recent labs is fine */ }
}

/** The two keys for a lab being set up, kept between reloads so a script already pasted into Apps Script stays valid. */
export function draftKeys(storage) {
  try {
    const k = JSON.parse(storage.getItem(DRAFT_KEY));
    if (k && typeof k.edit === 'string' && typeof k.view === 'string') return k;
  } catch { /* make new ones */ }
  const keys = makeKeys();
  try { storage.setItem(DRAFT_KEY, JSON.stringify(keys)); } catch { /* keys then live only until reload */ }
  return keys;
}
export function clearDraftKeys(storage) {
  try { storage.removeItem(DRAFT_KEY); } catch { /* nothing to clear */ }
}

/**
 * The start card.
 * Start view: your name, open a lab (paste its link, or pick a recent one), set up a new lab.
 * Wizard view: the steps for a lab owner, with the script to copy; creating returns here when it fails.
 * onOpen({ url, key, name }) and onCreate({ url, keys, labName, name }) return an error message (string) to show, or
 * nothing on success. getTemplate() resolves the connector script's text.
 * rotate = { url, labName }: open straight on "Change the lab's links" for a lab that is already set up (same sheet and
 * address, new keys); Cancel then just closes the card.
 */
export function mountSettings(root, { name = '', initialLink = '', message = '', recent = [], rotate = null, storage, getTemplate, onOpen, onCreate }) {
  const msg = el('p', { class: 'msg' }, message);
  const who = el('input', { type: 'text', placeholder: 'Your name', value: name, maxlength: NAME_MAX });
  const link = el('input', { type: 'url', placeholder: 'Paste the lab link', value: initialLink });
  const card = el('div', { class: 'card' });
  const wrap = el('div', { class: 'overlay' }, card);

  /** Run an action with every button switched off; show a returned string or a thrown error. */
  const run = async (action) => {
    const buttons = () => card.querySelectorAll('button');
    buttons().forEach((b) => { b.disabled = true; });
    msg.textContent = '';
    try {
      const out = await action();
      if (typeof out === 'string') msg.textContent = out;
    } catch (e) {
      msg.textContent = e?.message ?? String(e);
    }
    buttons().forEach((b) => { b.disabled = false; });
  };
  /** The person's name, remembered; an empty one is refused with a sentence. */
  const person = () => {
    const n = cleanName(who.value);
    if (n) rememberName(storage, n);
    return n;
  };

  const openByLink = () => {
    const n = person();
    if (!n) return 'Type your name first: it is shown next to what you change.';
    const parsed = parseLabLink(link.value);
    return parsed ? onOpen({ ...parsed, name: n }) : "That doesn't look like a LabelMyLab lab link. Ask the lab owner to press “Copy lab link” in the app.";
  };

  /** replaceChildren would draw a null as the word "null". */
  const show = (...children) => card.replaceChildren(...children.filter((c) => c != null));

  function startView() {
    card.classList.remove('wide');
    show(
      brand(),
      el('p', {}, 'What is where, and how much. Open your lab with its link, or set up a new one.'),
      el('h2', {}, 'Your name'),
      who,
      el('h2', {}, 'Open a lab'),
      link,
      el('button', { class: 'btn primary', type: 'button', onclick: () => run(openByLink) }, 'Open lab'),
      recent.length ? el('div', { class: 'recent' }, el('h2', {}, 'Recent labs'),
        recent.map((r) => el('button', {
          class: 'btn', type: 'button',
          onclick: () => run(() => (person() ? onOpen({ url: r.url, key: r.key, name: r.name }) : 'Type your name first: it is shown next to what you change.')),
        }, r.name || r.id))) : null,
      el('h2', {}, 'Lab owner?'),
      el('button', {
        class: 'btn', type: 'button',
        onclick: () => { msg.textContent = ''; if (person()) wizardView(); else msg.textContent = 'Type your name first: it is shown next to what you change.'; },
      }, 'Set up a new lab'),
      msg,
    );
  }

  function wizardView() {
    card.classList.add('wide');
    const keys = draftKeys(storage);
    const code = el('textarea', { class: 'code', readonly: true, rows: 8, spellcheck: 'false' });
    code.value = 'Loading the script…';
    getTemplate().then((t) => { code.value = connectorSource(t, keys); }, () => { code.value = ''; msg.textContent = 'Could not load the script. Check your connection and reload.'; });
    const copy = el('button', {
      class: 'btn', type: 'button',
      onclick: async () => {
        code.select();
        await navigator.clipboard?.writeText(code.value);
        copy.textContent = 'Copied';
        setTimeout(() => { copy.textContent = 'Copy script'; }, 1500);
      },
    }, 'Copy script');
    const strong = (t) => el('strong', {}, t);
    const address = el('input', { type: 'url', placeholder: 'https://script.google.com/macros/s/…/exec', value: rotate?.url ?? '' });
    const labName = el('input', { type: 'text', placeholder: 'Lab name, for example Smith Lab', maxlength: LAB_NAME_MAX });
    const steps = rotate
      ? [
        el('li', {}, 'Open your lab’s Google Sheet, then ', strong('Extensions → Apps Script'), '. Delete everything in the editor, then paste this new script:', code, copy),
        el('li', {}, 'Press ', strong('Deploy → Manage deployments'), ', click the pencil, set Version to ', strong('New version'), ', and press ', strong('Deploy'), '. The Web app URL stays the same.'),
        el('li', {}, 'Check this is your lab’s Web app URL, then press Connect:', address),
      ]
      : [
        el('li', {}, 'Make a Google Sheet: ', el('a', { href: 'https://sheets.new', target: '_blank', rel: 'noopener' }, 'sheets.new'), '. Name it anything.'),
        el('li', {}, 'In the sheet open ', strong('Extensions → Apps Script'), '. Delete everything in the editor, then paste this script:', code, copy),
        el('li', {}, 'Press ', strong('Deploy → New deployment'), '. Click the gear next to “Select type” and choose ', strong('Web app'),
          '. Set “Execute as” to ', strong('Me'), ' and “Who has access” to ', strong('Anyone'), ' (Google’s default is “Only myself”: change it, or the app cannot reach your sheet). Press Deploy.'),
        el('li', {}, 'Google asks you to allow access: choose your account, press ', strong('Advanced'), ', then “Go to … (unsafe)”, then Allow. It is your own script, so this is expected.'),
        el('li', {}, 'Copy the ', strong('Web app URL'), ' it shows (it ends in /exec) and paste it here:', address, labName),
      ];
    show(
      brand(rotate ? 'Change the lab’s links' : 'Set up a new lab'),
      el('p', {}, rotate
        ? 'This gives the lab new keys. Every old link stops working, so send the new links only to the people who should keep access. Your data stays as it is.'
        : 'Your lab’s data lives in a Google Sheet in your own Drive. About five minutes, once.'),
      el('ol', { class: 'steps' }, ...steps),
      el('div', { class: 'row' },
        el('button', {
          class: 'btn primary', type: 'button',
          onclick: () => run(() => {
            const url = address.value.trim();
            if (!isConnectorUrl(url)) return 'That does not look like the Web app URL. It starts with https://script.google.com/ and ends in /exec.';
            return onCreate({ url, keys, labName: rotate ? rotate.labName : cleanLabName(labName.value), name: cleanName(who.value) });
          }),
        }, 'Connect'),
        el('button', { class: 'btn', type: 'button', onclick: () => { msg.textContent = ''; if (rotate) wrap.remove(); else startView(); } }, rotate ? 'Cancel' : 'Back')),
      msg,
    );
  }

  if (rotate) wizardView();
  else startView();
  root.append(wrap);
  return { close: () => wrap.remove() };
}

const LABELS = { syncing: 'Syncing…', synced: 'Synced', offline: 'Offline — retrying', readonly: 'Read-only', signin: 'Link no longer works' };

/** Top-left status chip plus lab actions. getLinks() → { edit?: link, view?: link }, asked each time the bar repaints. */
export function mountStatusBar(root, { sync, getLinks, onSwitch, onInitialise, onStopSharing }) {
  const chip = el('button', { class: 'chip', type: 'button', onclick: () => sync.status() === 'signin' && onSwitch?.() });
  const init = el('button', { class: 'btn', type: 'button', onclick: onInitialise }, 'Initialise sheet');
  const copyButton = (label, which) => {
    const b = el('button', {
      class: 'btn', type: 'button',
      onclick: async () => {
        const link = getLinks()[which];
        if (!link) return;
        await navigator.clipboard?.writeText(link);
        b.textContent = 'Link copied';
        setTimeout(() => { b.textContent = label; }, 1500);
      },
    }, label);
    return b;
  };
  const copyEdit = copyButton('Copy lab link', 'edit');
  const copyView = copyButton('Copy view-only link', 'view');
  const stop = el('button', { class: 'btn', type: 'button', onclick: () => onStopSharing?.() }, 'Stop sharing');
  const sw = el('button', { class: 'btn', type: 'button', onclick: onSwitch }, 'Switch lab');
  const bar = el('div', { class: 'statusbar' }, chip, init, copyEdit, copyView, stop, sw);
  const paint = () => {
    const s = sync.status();
    const links = getLinks();
    chip.textContent = LABELS[s] ?? s;
    chip.dataset.status = s;
    init.hidden = !(sync.missingTabs().length > 0 && s !== 'readonly');
    copyEdit.hidden = !links.edit;
    copyView.hidden = !links.view;
    stop.hidden = !links.edit || !onStopSharing; // only someone who holds the edit key can take links back
  };
  const off = sync.subscribe(paint);
  paint();
  root.append(bar);
  return { close: () => { off(); bar.remove(); } };
}
