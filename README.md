# LabelMyLab

**What is where, and how much.** A shared, game-like 2.5D map of your lab: buildings, floors and rooms, with every fridge,
freezer, cabinet and instrument placed on the floor plan, what is stored in each (racks and items with
quantities, expiry and hazards), and what every machine is running, until when, and who started it.

There is no server and **nothing for whoever publishes the app to set up**: no accounts, no keys, no Google Cloud. The data
lives in **a Google Sheet your lab owns, in your own Drive**; a small script attached to that sheet lets the app read and write
it, and everyone with the lab's link sees the same lab.

> Status: built and tested against a fake sheet in the browser (`?mock=1`) and, for the real sheet connection, by running the
> connector script's actual text against a fake spreadsheet. **A real Google Sheet with a deployed script has not been tried
> end to end**, because that needs a Google account: follow "Set up a lab" once and tell me what Google shows if anything
> differs from the steps.

---

## Set up a lab (the lab owner, once, about five minutes)

1. Open the app and press **Set up a new lab**. It shows the steps with your lab's own script ready to copy.
2. Make a Google Sheet ([sheets.new](https://sheets.new)). In it open **Extensions → Apps Script**, delete what is there, and
   paste the script from the app.
3. Press **Deploy → New deployment**, choose **Web app**, set *Execute as* to **Me** and *Who has access* to **Anyone**, and Deploy.
   Google asks you to allow access once: **Advanced → Go to … (unsafe) → Allow**. It is your own script, so Google's "unverified"
   notice is expected.
4. Paste the **Web app URL** (ends in `/exec`) into the app, name your lab, and press **Connect**. The app creates the tabs and a
   starter building, floor and room.
5. Press **Copy lab link** and send it to your teammates. **Copy view-only link** gives a link that can look but not change.

Teammates open the link, type their name once (it is shown next to what they change), and they are in: no Google sign-in.

**Read this before sharing:** access is **by link**. Anyone who has the lab link can read and change the lab, and anyone with the
view-only link can read it. The keys inside are random and cannot be guessed, but a link that leaks is a lab that leaks: send it
privately. Names are typed by people and not verified. If a link gets out, set the lab up again (a new script means new keys) and
share the new link. The data is also an ordinary sheet in your Drive: you can open it, sort it, and see its version history.

### Stop sharing a lab

In the app press **Stop sharing** (lab owners only), or do it by hand:

- **Turn sharing off for everyone.** In the sheet: **Extensions → Apps Script → Deploy → Manage deployments**, click the pencil, set
  **Who has access** to **Only myself**, set Version to **New version**, and **Deploy**. Every link stops working at once, yours too.
  To share again, set it back to **Anyone** the same way.
- **Keep sharing, but lock out the old links.** Press **Stop sharing → Change the links…**: the app makes a new script with new
  keys; paste it over the old one, **Deploy → Manage deployments → pencil → New version → Deploy** (the Web app URL stays the
  same), and press **Connect**. Every old link, edit and view-only, now says "link no longer works". Send the new links only to the
  people who should keep access. Your data stays as it is.
- Neither way can remove what someone already saw: a device that opened the lab keeps a local copy of it. A link cannot be taken
  back from one person only; changing the links affects everyone, and you share the new ones again.

### Finding your way around

| You want to… | Do this |
|---|---|
| Move between buildings, floors, rooms | Click a block to go in; **Esc**, the ↑ button or the breadcrumb to go up |
| See what is inside a freezer | Click it: the door swings open and a list shows everything inside, grouped by rack, with quantities, who keeps each item and warnings (low, out of stock, expired). Click an item to open its details |
| Add things to a fridge | In the list press **+ Add item** (name, how much, unit) or **+ Add rack**; **+ item** under a rack adds to that rack. Older drawers and boxes still show, but new ones cannot be added |
| Take or add stock | Click an item in the panel, then **Take / Add / Set**: the history is kept |
| Start an instrument run | Open the instrument, fill in what, who and when it ends, **Start run**; **Mark collected** when you are done |
| Rearrange the lab | **Edit layout** (bottom left): pick equipment to place it, drag to move, **R** to turn, add rooms and floors |
| Find something | Press **/** and type a name, CAS number or lot: you get the full path and the lab-wide total |
| See problems | **Attention** lists expired, expiring, low and out-of-stock items and unsafe storage |
| Everything in one table | **Inventory** (filters, sort, Export CSV: filtered to low stock it is a reorder list) |
| Check every fridge and freezer at once | **Storage**: one live card per unit with counts, who keeps what, problems and last change |
| See who is using what | **Usage**: what is running now, who used what over 7 / 30 days, and a feed of runs and stock changes |
| Add many chemicals at once | In the add form press **Paste many…**: paste rows copied from a spreadsheet (first row names the columns) |

Fridges, freezers and cabinets never "run": placing one in the lab means it is on. Run status and the run animations are for
instruments and devices (incubators, centrifuges, microwaves, imagers, sequencers…).

---

## The sheet, for people who open it by hand

The app creates these tabs (row 1 is the header), and writes every cell as plain text so ids like `00123456`, dates and values starting
with `=` stay exactly as written. Rows are matched by `id`, never by position, so you can sort or edit freely;
extra columns and tabs are ignored and preserved. Delete a row by putting `1` in its `deleted` column.

| Tab | Columns |
|---|---|
| `buildings` | `id, name, position, updated_at, updated_by, deleted` |
| `floors` | `id, building_id, name, level, updated_at, updated_by, deleted` |
| `rooms` | `id, floor_id, name, x, z, w, d, position, updated_at, updated_by, deleted` |
| `equipment` | `id, room_id, kind, name, x, z, rot, w, d, h, color, archetype, temp_c, owner, notes, status, running_label, run_user, run_start, run_end, updated_at, updated_by, deleted` |
| `contents` | `id, equipment_id, parent_id, type, label, notes, owner, position, category, cas, concentration, state, quantity, unit, min_qty, lot, supplier, catalog_no, received, expiry, hazard, sds_url, slot, grid, updated_at, updated_by, deleted` |
| `log` | `id, content_id, action, delta, unit, qty_after, note, updated_at, updated_by, deleted`: stock changes and run history |
| `meta` | `key, value, updated_at, updated_by` |

Positions are metres from the back-left corner of the room. Dates are `YYYY-MM-DD`; timestamps are ISO 8601 UTC. `hazard` is a
comma-separated list from: flammable, oxidizer, acid, base, toxic, corrosive, irritant, health, environmental, explosive,
compressed_gas, water_reactive, cryogenic, biohazard, radioactive.

Good to know: the app checks for teammates' changes about every 15 seconds; if two people change the same row, the second edit
is refused with a message ("Priya changed this a moment ago") and the newer version is shown. Each check reads the
whole sheet through the script (about a second or two), and Google lets a free script run about 30 requests at once, which is plenty
for a lab.

---

## Developing

```bash
npm test         # unit tests (Node's built-in runner, no dependencies)
npm run serve    # http://localhost:8123 with caching switched off
npm run sw       # refresh the offline file list in sw.js after adding or removing a file
python3 scripts/make-icons.py   # redraw the PNG icons from icons/logo.svg (needs ImageMagick)
```

No build step: the app is plain ES modules plus one vendored file (`vendor/three.module.min.js`, Three.js r160).

Useful URL parameters on the dev server:

| Parameter | Effect |
|---|---|
| `?mock=1` | Use a fake sheet kept in the browser (no Google needed); two tabs on the same address share it |
| `?mock=connector` | Try the whole flow (set up a lab, open by link, view-only link) with the real connector script running against a fake spreadsheet in the browser: paste any `https://script.google.com/macros/s/<anything>/exec` as the Web app URL |
| `&readonly=1` | Pretend to be a viewer |
| `&user=sam@lab` | With `?mock=1`: who you are (stamped on edits) |
| `&poll=1500` | Sync every 1.5 s instead of 15 s |
| `?gallery=1` / `?gallery=catalog` | One model per archetype / every equipment type, with Open and Run buttons |

The sheet connection is the script [`src/gateway/connector.gs`](src/gateway/connector.gs). Publishing the app: any static host works
(for example GitHub Pages: Settings → Pages → deploy from `main`); there is nothing to configure.

Not in v1: outside chemical databases, barcode/QR scanning, ordering, emailed alerts, sound, offline editing, multiple
buildings arranged on a map (buildings sit in a row), stairs and corridors.
