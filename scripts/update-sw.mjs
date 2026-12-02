// Rewrites the SHELL list in sw.js from the files on disk. Run: npm run sw   (the test suite fails if the list is stale).
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const walk = (dir) => readdirSync(join(root, dir)).sort().flatMap((f) => {
  const p = `${dir}/${f}`;
  return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
});

const files = ['./', 'index.html', 'manifest.webmanifest', 'vendor/three.module.min.js', ...walk('icons'), ...walk('src')];
const sw = readFileSync(join(root, 'sw.js'), 'utf8');
const list = `[\n${files.map((f) => `  ${JSON.stringify(f)}`).join(',\n')}\n]`; // plain JSON: the test parses it
writeFileSync(join(root, 'sw.js'), sw.replace(/\/\*shell\*\/\s*\[[\s\S]*?\]/, `/*shell*/ ${list}`));
console.log(`sw.js now caches ${files.length} files`);
