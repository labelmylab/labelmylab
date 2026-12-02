// Service worker: lets the installed app open offline. Same-origin files are fetched from the network first (so a new
// deploy is picked up straight away) and kept in a cache that is used when the network is not there. Requests to other
// origins (Google sign-in, the Picker, the Sheets API) are never touched: data always comes live from Google, and the
// app keeps its own copy of the last synced lab in localStorage.
// The list below is rewritten by `npm run sw`; the test suite fails if it misses a file.
const CACHE = 'labelmylab-v1';
const SHELL = /*shell*/ [
  "./",
  "index.html",
  "manifest.webmanifest",
  "vendor/three.module.min.js",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/logo.svg",
  "src/catalog/catalog.js",
  "src/dev/connectorHost.js",
  "src/dev/fakeSpreadsheet.js",
  "src/dev/mockConnector.js",
  "src/gallery.js",
  "src/gateway/connector.gs",
  "src/main.js",
  "src/model/contentsview.js",
  "src/model/edit.js",
  "src/model/inventory.js",
  "src/model/inventoryview.js",
  "src/model/layout.js",
  "src/model/places.js",
  "src/model/schema.js",
  "src/model/seed.js",
  "src/model/slots.js",
  "src/model/status.js",
  "src/model/store.js",
  "src/model/usage.js",
  "src/nav.js",
  "src/scene/archetypes/bench_door.js",
  "src/scene/archetypes/bench_lid.js",
  "src/scene/archetypes/chest_lid.js",
  "src/scene/archetypes/custom.js",
  "src/scene/archetypes/drawers.js",
  "src/scene/archetypes/fixture.js",
  "src/scene/archetypes/hood.js",
  "src/scene/archetypes/index.js",
  "src/scene/archetypes/instrument.js",
  "src/scene/archetypes/storage_cabinet.js",
  "src/scene/archetypes/surface.js",
  "src/scene/archetypes/upright_door.js",
  "src/scene/badges.js",
  "src/scene/boxview.js",
  "src/scene/equipment.js",
  "src/scene/labels.js",
  "src/scene/levels.js",
  "src/scene/parts.js",
  "src/scene/room.js",
  "src/scene/stage.js",
  "src/scene/tween.js",
  "src/sync/connector.js",
  "src/sync/mockSheets.js",
  "src/sync/sync.js",
  "src/ui/attention.js",
  "src/ui/breadcrumb.js",
  "src/ui/buildbar.js",
  "src/ui/bulkpaste.js",
  "src/ui/dialogs.js",
  "src/ui/dom.js",
  "src/ui/inventory.js",
  "src/ui/itemform.js",
  "src/ui/labelprint.js",
  "src/ui/movedialog.js",
  "src/ui/page.js",
  "src/ui/pages.js",
  "src/ui/panel.js",
  "src/ui/placebar.js",
  "src/ui/rendergate.js",
  "src/ui/savenote.js",
  "src/ui/search.js",
  "src/ui/settings.js",
  "src/ui/stopsharing.js",
  "src/ui/toast.js",
  "src/ui/unplaced.js"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) { const copy = response.clone(); caches.open(CACHE).then((cache) => cache.put(event.request, copy)); }
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }).then((hit) => hit ?? caches.match('index.html'))),
  );
});
