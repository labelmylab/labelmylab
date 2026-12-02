import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), 'utf8');
const walk = (dir) => readdirSync(join(root, dir)).flatMap((f) => {
  const p = `${dir}/${f}`;
  return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
});

function shell() {
  const m = read('sw.js').match(/\/\*shell\*\/\s*(\[[\s\S]*?\])/);
  assert.ok(m, 'sw.js must keep its file list as `const SHELL = /*shell*/ [...]` (a JSON array)');
  return JSON.parse(m[1]);
}

test('the service worker caches every file the app needs, so a forgotten file fails here', () => {
  const list = shell();
  const needed = ['index.html', 'manifest.webmanifest', 'vendor/three.module.min.js', 'icons/icon-192.png', 'icons/icon-512.png', ...walk('src')];
  for (const f of needed) assert.ok(list.includes(f), `sw.js does not cache ${f}`);
  for (const f of list.filter((x) => x !== './')) assert.ok(existsSync(join(root, f)), `sw.js lists ${f} but it does not exist`);
  assert.equal(new Set(list).size, list.length, 'no duplicates');
});

test('every module the pages import is inside src/ or vendor/ (nothing else needs caching)', () => {
  const list = shell();
  for (const file of walk('src')) {
    for (const m of read(file).matchAll(/from\s+'(\.[^']+)'/g)) {
      const target = relative(root, join(root, file, '..', m[1]));
      assert.ok(list.includes(target), `${file} imports ${target}, which sw.js does not cache`);
    }
  }
});

test('the manifest describes an installable app with real icons', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(manifest.name && manifest.short_name);
  for (const size of ['192x192', '512x512']) {
    const icon = manifest.icons.find((i) => i.sizes === size);
    assert.ok(icon, `no ${size} icon`);
    assert.ok(existsSync(join(root, icon.src)), icon.src);
    assert.equal(readFileSync(join(root, icon.src)).subarray(1, 4).toString(), 'PNG', `${icon.src} is not a PNG`);
  }
});

test('index.html links the manifest and the app registers the service worker', () => {
  assert.match(read('index.html'), /<link rel="manifest" href="manifest\.webmanifest">/);
  assert.match(read('src/main.js'), /serviceWorker\.register\('\.\/sw\.js'\)/);
});

test('the service worker never touches requests to other origins (Google sign-in and the Sheets API)', () => {
  const sw = read('sw.js');
  assert.match(sw, /url\.origin !== location\.origin/);
});
