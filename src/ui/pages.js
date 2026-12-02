// The two live pages in the top bar: Storage (how every fridge, freezer and cabinet stands) and Usage (what every
// instrument is doing, who has been using what, and the recent activity). Both redraw as the sheet syncs; countdowns tick
// every second without redrawing. Clicking a card or row opens that thing in the scene.
import { el } from './dom.js';
import { openPage } from './page.js';
import { buildIndex, locate } from '../model/store.js';
import { formatCountdown } from '../model/status.js';
import { activityFeed, equipmentNow, storageSummary, storageUnits, usageSummary } from '../model/usage.js';

const when = (iso) => (Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '');
const hours = (minutes) => `${Math.round((minutes / 60) * 10) / 10} h`;
const pill = (text, level) => el('span', { class: `badge ${level}` }, text);

export function mountPages(root, { sync, onOpen }) {
  const storageBtn = el('button', { class: 'btn', type: 'button', onclick: openStorage }, 'Storage');
  const usageBtn = el('button', { class: 'btn', type: 'button', onclick: openUsage }, 'Usage');
  root.append(storageBtn, usageBtn);
  const go = (page, ref) => { page.close(); onOpen(locate(buildIndex(sync.getData()), ref)); };

  function openStorage() {
    const page = openPage('Storage status');
    const filter = { room: '', problems: false };
    const room = el('select', { onchange: (e) => { filter.room = e.target.value; draw(); } });
    const only = el('label', { class: 'hz' }, el('input', { type: 'checkbox', onchange: (e) => { filter.problems = e.target.checked; draw(); } }), 'Only units with problems');
    const strip = el('div', { class: 'summary' });
    const grid = el('div', { class: 'cards' });
    page.body.append(el('div', { class: 'filters' }, room, only, el('span', { class: 'muted' }, 'live: updates as your teammates change things')), strip, grid);

    function draw() {
      const all = storageUnits(buildIndex(sync.getData()), Date.now());
      const places = [...new Set(all.map((u) => u.path))].sort();
      room.replaceChildren(el('option', { value: '' }, 'All rooms'), ...places.map((p) => el('option', { value: p, selected: p === filter.room }, p)));
      const units = all.filter((u) => (!filter.room || u.path === filter.room) && (!filter.problems || Object.values(u.alerts).some(Boolean)));
      const s = storageSummary(units);
      strip.replaceChildren(...[
        [s.units, 'storage units', ''], [s.items, 'items stored', ''], [s.expired, 'expired', 'bad'], [s.out, 'out of stock', 'bad'],
        [s.low, 'low stock', 'warn'], [s.soon, 'expiring soon', 'warn'], [s.warnings, 'unsafe storage', 'warn'],
      ].map(([n, label, level]) => el('div', { class: `stat ${n && level ? level : ''}` }, el('strong', {}, n), el('span', {}, label))));
      grid.replaceChildren(...(units.length ? units.map((u) => card(u)) : [el('p', { class: 'muted' }, 'No storage units match.')]));
    }

    function card(u) {
      const a = u.alerts;
      const badges = [
        a.expired && pill(`${a.expired} expired`, 'bad'), a.out && pill(`${a.out} out`, 'bad'), a.low && pill(`${a.low} low`, 'warn'),
        a.soon && pill(`${a.soon} expiring soon`, 'warn'), a.warnings && pill(`${a.warnings} unsafe storage`, 'warn'),
      ].filter(Boolean);
      return el('div', { class: 'card2', onclick: () => go(page, u.ref) },
        el('div', { class: 'row' }, el('h3', {}, u.name), u.tempC != null ? el('span', { class: 'chip3' }, `${u.tempC} °C`) : null),
        el('p', { class: 'muted' }, u.path),
        el('p', {}, `${u.boxes} box${u.boxes === 1 ? '' : 'es'} · ${u.items} item${u.items === 1 ? '' : 's'}`),
        u.keepers.length ? el('div', { class: 'keepers' }, ...u.keepers.map((k) => el('span', { class: 'owner', title: 'Kept by' }, `${k.owner} · ${k.count}`))) : el('p', { class: 'muted' }, 'Empty'),
        badges.length ? el('div', { class: 'badges' }, ...badges) : el('div', { class: 'badges' }, pill('all clear', 'ok')),
        u.lastChange ? el('p', { class: 'muted' }, `Last change: ${u.lastChange.by || 'someone'} · ${when(u.lastChange.at)}`) : null);
    }

    page.onClose(sync.subscribe(draw));
    draw();
  }

  function openUsage() {
    const page = openPage('Usage');
    let days = 7;
    const window7 = (n, label) => el('button', { class: 'btn', type: 'button', onclick: () => { days = n; draw(); } }, label);
    const body = el('div', {});
    page.body.append(el('div', { class: 'filters' }, window7(7, 'Last 7 days'), window7(30, 'Last 30 days'), el('span', { class: 'muted' }, 'live: countdowns tick every second')), body);

    function draw() {
      const data = sync.getData();
      const ix = buildIndex(data);
      const now = Date.now();
      const machines = equipmentNow(data, ix, now);
      const sum = usageSummary(data, ix, now, days);
      const feed = activityFeed(data, ix, 40);
      const topMinutes = Math.max(1, ...sum.equipment.map((e) => e.minutes));

      const nowRows = machines.map((m) => el('tr', { class: 'clickable', onclick: () => go(page, m.ref) },
        el('td', {}, m.name), el('td', {}, pill(m.state === 'done' ? '✓ done' : m.state, m.state === 'running' ? 'ok' : m.state === 'done' ? 'warn' : 'idle')),
        el('td', {}, m.label), el('td', {}, m.user),
        el('td', {}, m.state === 'running' && Number.isFinite(m.endMs) ? el('strong', { class: 'cd', 'data-end': m.endMs }, formatCountdown(m.remainingMs)) : m.state === 'done' ? 'waiting to be collected' : m.lastUsed ? el('span', { class: 'muted' }, `last: ${m.lastUsed.by} · ${when(m.lastUsed.at)}`) : ''),
        el('td', { class: 'muted' }, m.path)));

      body.replaceChildren(
        el('h2', {}, 'Equipment right now'),
        machines.length ? el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, ['Equipment', 'State', 'What', 'Who', 'Time', 'Where'].map((h) => el('th', {}, h)))), el('tbody', {}, nowRows)))
          : el('p', { class: 'muted' }, 'No instruments or devices in this lab yet.'),
        el('h2', {}, `Who is using what (${days} days: ${sum.runs} runs, ${hours(sum.minutes)})`),
        sum.people.length ? el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, ['Person', 'Runs', 'Equipment time', 'Stock taken'].map((h) => el('th', {}, h)))),
          el('tbody', {}, sum.people.map((p) => el('tr', {}, el('td', {}, p.user), el('td', {}, p.runs), el('td', {}, hours(p.minutes)), el('td', {}, `${p.takes} time${p.takes === 1 ? '' : 's'}`))))))
          : el('p', { class: 'muted' }, 'Nothing used in this window.'),
        el('h2', {}, 'Most used equipment'),
        sum.equipment.length ? el('div', {}, ...sum.equipment.slice(0, 10).map((e) => el('div', { class: 'barrow', onclick: () => go(page, e.ref) },
          el('span', {}, e.name), el('span', { class: 'bar' }, el('i', { style: `width:${Math.round((e.minutes / topMinutes) * 100)}%` })), el('span', { class: 'muted' }, `${e.runs} run${e.runs === 1 ? '' : 's'} · ${hours(e.minutes)}`))))
          : el('p', { class: 'muted' }, 'No runs in this window.'),
        el('h2', {}, 'Recent activity'),
        feed.length ? el('ul', { class: 'feed' }, ...feed.map((f) => el('li', {}, el('span', { class: 'muted' }, when(f.at)), ` ${f.text}`))) : el('p', { class: 'muted' }, 'No activity recorded yet.'));
    }

    const ticker = setInterval(() => {
      const cds = page.body.querySelectorAll('.cd');
      for (const node of cds) {
        const left = Number(node.dataset.end) - Date.now();
        if (left <= 0) { draw(); return; } // a run just ended: redraw so it moves to "done"
        node.textContent = formatCountdown(left);
      }
    }, 1000);
    page.onClose(() => clearInterval(ticker));
    page.onClose(sync.subscribe(draw));
    draw();
  }

  return { close() { storageBtn.remove(); usageBtn.remove(); } };
}
