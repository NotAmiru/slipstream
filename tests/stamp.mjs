// Writes a content hash into sw.js so a changed shell always produces a new cache.
//   node tests/stamp.mjs           stamp
//   node tests/stamp.mjs --check   fail if stale, or if the file list and the disk disagree
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const swPath = path.join(root, 'sw.js');
const VERSION = /const VERSION = '([^']*)';/;
const sw = readFileSync(swPath, 'utf8');
const fail = (lines) => { console.error(lines.join('\n')); process.exit(1); };

const list = sw.match(/const FILES = \[([\s\S]*?)\];/);
if (!list || !VERSION.test(sw)) fail(['sw.js: FILES or VERSION not found']);
const files = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

const walk = (dir, ext) => {
  const abs = path.join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && ext.test(e.name))
    .map((e) => path.relative(root, path.join(e.parentPath, e.name)).replaceAll('\\', '/'));
};
const onDisk = [
  ...['index.html', 'manifest.webmanifest'].filter((f) => existsSync(path.join(root, f))),
  ...walk('css', /\.css$/), ...walk('js', /\.js$/), ...walk('icons', /\.(png|svg)$/),
];

const problems = [
  ...files.filter((f, i) => files.indexOf(f) !== i).map((f) => `Listed twice in sw.js: ${f}`),
  ...files.filter((f) => !onDisk.includes(f)).map((f) => `Listed in sw.js but missing on disk: ${f}`),
  ...onDisk.filter((f) => !files.includes(f)).map((f) => `On disk but not listed in sw.js: ${f}`),
];
if (problems.length) fail(problems);

const hash = createHash('sha256');
const add = (name, bytes) => hash.update(`${name}\0${bytes.length}\0`).update(bytes);
// Line endings are normalised so Windows and CI checkouts agree.
const text = (s) => Buffer.from(s.replace(/\r\n/g, '\n'));
for (const f of [...files].sort()) {
  const bytes = readFileSync(path.join(root, f));
  add(f, f.endsWith('.png') ? bytes : text(bytes.toString('utf8')));
}
add('sw.js', text(sw.replace(VERSION, "const VERSION = '';")));
const version = hash.digest('hex').slice(0, 12);
const current = sw.match(VERSION)[1];

if (process.argv.includes('--check')) {
  if (current !== version) fail([`sw.js is stale (${current}, expected ${version}). Run: node tests/stamp.mjs`]);
  console.log(`sw.js up to date: ${version}, ${files.length} files`);
} else {
  if (current !== version) writeFileSync(swPath, sw.replace(VERSION, `const VERSION = '${version}';`));
  console.log(`sw.js ${current === version ? 'already' : 'stamped'} ${version}, ${files.length} files`);
}
