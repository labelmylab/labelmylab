// Boot. URL params: mock=1 (a fake sheet kept in the browser), mock=connector (the real connector script on a fake
// spreadsheet, to try the whole setup flow), readonly=1 (mock viewer), poll=<ms>, user=<name>.
import { createMockSheets } from './sync/mockSheets.js';
import { createConnectorClient, parseLabLink, labLink, labIdOf } from './sync/connector.js';
import { createSync } from './sync/sync.js';
import { createStage } from './scene/stage.js';
import { showRoom } from './scene/room.js';
import { createNav } from './nav.js';
import { mountPanel } from './ui/panel.js';
import { mountEditBar } from './ui/buildbar.js';
import { mountBreadcrumb } from './ui/breadcrumb.js';
import { mountPlaceBar } from './ui/placebar.js';
import { askCustom } from './ui/dialogs.js';
import { ARCHETYPE_NAMES } from './catalog/catalog.js';
import { mountSearch } from './ui/search.js';
import { mountInventory } from './ui/inventory.js';
import { mountAttention } from './ui/attention.js';
import { mountPages } from './ui/pages.js';
import { mountUnplaced } from './ui/unplaced.js';
import { toast } from './ui/toast.js';
import { mountStopSharing } from './ui/stopsharing.js';
import { mountSettings, mountStatusBar, readName, recentLabs, rememberLab, clearDraftKeys } from './ui/settings.js';

export const params = Object.fromEntries(new URLSearchParams(location.search));
const ui = document.getElementById('ui');
const app = (window.__labelmylab = { params });
const mock = params.mock === '1';
const mockConnector = params.mock === 'connector';

const stage = createStage(document.getElementById('stage'));
app.stage = stage;

// Lets the installed app open offline (sw.js caches the app files; the lab's data is never cached by it).
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('./sw.js').catch(() => {});

let sync = null;
let lab = null; // { id, name, url, key } of the open lab
let settings = null;
let statusBar = null;
let panel = null;
let editBar = null;
let breadcrumb = null;
let placeBar = null;
let search = null;
let unplaced = null;
let inventory = null;
let attentionBtn = null;
let pages = null;
let nav = null;
let roomView = null;
const currentUser = () => (mock ? params.user ?? 'you@lab' : readName(localStorage) || params.user || '');

let templateText = null;
/** The connector script's text (what a lab owner pastes into Apps Script). */
const getTemplate = () => (templateText ??= fetch(new URL('./gateway/connector.gs', import.meta.url)).then((r) => r.text()).catch((e) => { templateText = null; throw e; }));
let mockFetch = null;
/** undefined = the browser's own fetch; ?mock=connector swaps in the fake script. */
async function labFetch() {
  if (!mockConnector) return undefined;
  mockFetch ??= (await import('./dev/mockConnector.js')).createMockConnector({ storage: localStorage, getTemplate });
  return mockFetch;
}

/** The room level: nav asks for a room view, and everything that edits or selects inside it is wired here. */
function makeRoom(roomId, opts) {
  const room = showRoom(stage, () => sync.getData(), roomId, {
    edit: (tab, row) => sync.edit(tab, row),
    user: currentUser,
    up: () => nav?.up(),
    glideMs: opts.glideMs,
    liftRoof: opts.liftRoof,
  });
  room.onSelect((id) => (id ? panel?.show(id) : panel?.hide()));
  return room;
}

function teardown() {
  sync?.stop();
  nav?.dispose();
  breadcrumb?.close();
  placeBar?.close();
  search?.close();
  unplaced?.close();
  inventory?.close();
  attentionBtn?.close();
  pages?.close();
  statusBar?.close();
  panel?.close();
  editBar?.close();
  nav = breadcrumb = placeBar = search = unplaced = inventory = attentionBtn = pages = statusBar = panel = editBar = roomView = null;
}

/** Open a search hit: places go straight there; equipment and what is stored in it open in their room. */
async function openHit(hit) {
  const { ref } = hit;
  if (ref.kind === 'building' || ref.kind === 'floor' || ref.kind === 'room') { await nav.go(ref); return; }
  if (!hit.roomId) { toast('That one is unplaced. Fix it from the ⚠ list at the top.'); return; }
  await nav.go({ kind: 'room', id: hit.roomId });
  const room = nav.room();
  if (!room) return;
  await room.select(hit.equipmentId);
  if (ref.kind === 'content') await room.selectContent(ref.id);
}

async function start(client, open) {
  teardown();
  lab = open;
  const id = open.id;
  sync = createSync({
    client,
    user: currentUser,
    onToast: toast,
    pollMs: Number(params.poll) || 15000,
    storage: localStorage,
    cacheKey: `labelmylab-cache-${id}`,
  });
  Object.assign(app, { sync, client, sheetId: id });
  if (open.url) rememberLab(localStorage, open, { readonly: open.readonly });
  await sync.start();

  panel = mountPanel(ui, {
    sync,
    getUser: currentUser,
    onSelectContent: (cid) => roomView?.selectContent(cid),
    onClose: () => roomView?.select(null),
    getEditMode: () => editBar?.isOn() ?? false,
  });
  editBar = mountEditBar(ui, {
    sync,
    onMode: (on) => { roomView?.setEditMode(on); nav?.setEditMode(on); placeBar?.setEditMode(on); panel?.refresh(); },
    onPick: async (slug) => {
      if (slug !== 'custom') { roomView?.startPlacing(slug); return; }
      const custom = await askCustom(ARCHETYPE_NAMES); // a custom item is described first, then placed like any other
      if (custom) roomView?.startPlacing('custom', custom);
      else editBar?.clearPick();
    },
  });
  statusBar = mountStatusBar(ui, {
    sync,
    getLinks: () => {
      const k = client.keys?.() ?? {};
      const link = (key) => (key && open.url ? labLink(location.origin, location.pathname, open.url, key) : null);
      return { edit: link(k.edit), view: link(k.view) };
    },
    onSwitch: () => { teardown(); showSettings(); },
    onInitialise: async () => { await client.initialise(); await sync.refresh(); },
    onStopSharing: () => mountStopSharing(ui, { labName: open.name, onChangeLinks: () => showSettings({ rotate: { url: open.url, labName: open.name } }) }),
  });
  placeBar = mountPlaceBar(editBar.element, { sync, getUser: currentUser });
  const top = document.querySelector('.statusbar');
  unplaced = mountUnplaced(top, { sync, getUser: currentUser });
  search = mountSearch(top, { sync, onGo: openHit });
  attentionBtn = mountAttention(top, { sync, onGo: openHit });
  inventory = mountInventory(top, { sync, onGo: openHit });
  pages = mountPages(top, { sync, onOpen: openHit });
  breadcrumb = mountBreadcrumb(ui, { onGo: (ref) => nav.go(ref), onUp: () => nav.up() });
  nav = createNav({
    stage,
    getData: () => sync.getData(),
    sheetId: id,
    storage: localStorage,
    makeRoom,
    edit: (tab, row) => sync.edit(tab, row),
    warn: toast,
    onChange: (ref, trail, room) => {
      placeBar?.set(ref, editBar?.isOn() ?? false);
      roomView = room;
      app.room = room;
      room?.setEditMode(editBar?.isOn() ?? false);
      panel?.hide();
      breadcrumb?.set(ref, sync.getData());
    },
  });
  app.nav = nav;
  sync.subscribe((data) => {
    nav?.update(data);
    if (nav?.current()) breadcrumb?.set(nav.current(), data);
  });
  await nav.start();
}

/** Open a lab by its address and key. Returns an error message to show, or nothing once it is open. */
async function connectLab({ url, key, name }) {
  const client = createConnectorClient({ url, key, fetch: await labFetch() });
  let loaded;
  try {
    loaded = await client.load(); // checks the address answers and the key fits
  } catch (e) {
    return e?.message ?? String(e);
  }
  const labName = loaded.data.meta.find((m) => m.key === 'lab_name')?.value || name || 'My lab';
  settings?.close();
  await start(client, { id: labIdOf(url), name: labName, url, key, readonly: loaded.readonly });
}

/** The lab owner has pasted the script and the Web app URL: check it, set the sheet up, remember the lab's name, open it. */
async function createLab({ url, keys, labName }) {
  const client = createConnectorClient({ url, key: keys.edit, fetch: await labFetch() });
  try {
    await client.load();
    await client.initialise();
    await client.upsert('meta', { key: 'lab_name', value: labName, updated_at: '', updated_by: currentUser() }, null);
  } catch (e) {
    return e?.message ?? String(e);
  }
  clearDraftKeys(localStorage);
  settings?.close();
  await start(client, { id: labIdOf(url), name: labName, url, key: keys.edit });
}

function showSettings({ initialLink = '', message = '', rotate = null } = {}) {
  settings?.close();
  settings = mountSettings(ui, {
    name: readName(localStorage),
    initialLink,
    message,
    rotate,
    recent: recentLabs(localStorage),
    storage: localStorage,
    getTemplate,
    onOpen: connectLab,
    onCreate: createLab,
  });
}

async function boot() {
  if (params.gallery) {
    const { gallery } = await import('./gallery.js'); // development view of every archetype (or ?gallery=catalog: every catalog item)
    gallery(stage, ui, params.gallery);
    return;
  }
  if (mock) {
    const client = createMockSheets({ readonly: params.readonly === '1' });
    if ((await client.load()).missing.length && params.readonly !== '1') await client.initialise();
    await start(client, { id: 'mock', name: 'Mock lab' });
    return;
  }
  const link = parseLabLink(location.hash);
  if (link && readName(localStorage)) {
    const problem = await connectLab(link); // a lab link opens the lab straight away once the device knows the person's name
    if (!problem) return;
    showSettings({ initialLink: location.href, message: problem });
    return;
  }
  showSettings({ initialLink: link ? location.href : '' });
}

boot();
