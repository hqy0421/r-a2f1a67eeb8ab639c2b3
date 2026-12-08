import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ArchiveManifest } from '../catalog/manifest.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'build');
const digest = data => createHash('sha256').update(data).digest('hex');
await mkdir(path.join(out, 'chunks'), { recursive: true });
const catalogue = JSON.parse(await readFile(path.join(root, 'sample/catalogue.json')));
const assets = new Map();
const active = new Set();
async function emit(id) {
  if (active.has(id)) throw new Error('Circular chunk ' + id);
  if (assets.has(id)) return assets.get(id);
  active.add(id);
  const code = await readFile(path.join(root, 'chunks', id + '.mjs'), 'utf8');
  const imports = [];
  let compiled = code;
  // The archive chunk sources use single-line, relative static imports.
  const specs = [...code.matchAll(/^import .+ from '(\.\/([a-z][a-z0-9-]*)\.mjs)';$/gm)];
  for (const [, spec, dep] of specs) {
    const asset = await emit(dep);
    compiled = compiled.replace("'" + spec + "'", "'./" + asset.file + "'");
    if (!imports.includes(dep)) imports.push(dep);
  }
  const file = id + '.' + digest(compiled).slice(0, 12) + '.mjs';
  const asset = { id, file, bytes: Buffer.byteLength(compiled), imports };
  await writeFile(path.join(out, 'chunks', file), compiled);
  assets.set(id, asset);
  active.delete(id);
  return asset;
}
for (const route of catalogue.routes) await emit(route.entry);
const files = await readdir(path.join(root, 'chunks'));
if (files.filter(name => name.endsWith('.mjs')).length !== assets.size) {
  throw new Error('Unpublished archive chunk');
}
const document = { format: 1, ...catalogue, assets: [...assets.values()] };
const specimen = await readFile(path.join(root, 'sample/specimen.json'));
document.build = digest(JSON.stringify(document) + '\n' + specimen.toString()).slice(0, 16);
new ArchiveManifest(document);
for (const dir of ['catalog', 'navigation', 'scheduling', 'evidence', 'release', 'desk']) {
  await cp(path.join(root, dir), path.join(out, dir), { recursive: true });
}
await writeFile(path.join(out, 'specimen.json'), specimen);
await writeFile(path.join(out, 'manifest.json'), JSON.stringify(document, null, 2) + '\n');
const current = new Set(document.assets.map(asset => asset.file));
for (const filename of await readdir(path.join(out, 'chunks'))) {
  if (!current.has(filename) && /^[a-z][a-z0-9-]*\.[a-f0-9]{12}\.mjs$/.test(filename)) {
    await unlink(path.join(out, 'chunks', filename));
  }
}
console.log(JSON.stringify({ build: document.build, pages: catalogue.routes.length, modules: assets.size }));
