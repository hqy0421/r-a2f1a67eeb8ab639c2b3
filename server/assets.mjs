import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { ArchiveManifest } from '../catalog/manifest.mjs';

const media = new Map([
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.html', 'text/html; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
]);

function payload(name, content) {
  const type = media.get(path.extname(name));
  if (!type) throw new Error('Unknown archive media type');
  return { type, buffer: content, length: content.byteLength };
}

export class BuiltArchive {
  static async open(directory) {
    const raw = await readFile(path.join(directory, 'manifest.json'));
    const document = JSON.parse(raw);
    const archive = new BuiltArchive(document);
    archive.public.set('/manifest.json', payload('manifest.json', raw));
    for (const area of ['catalog', 'navigation', 'scheduling', 'evidence', 'release', 'desk']) {
      const dir = path.join(directory, area);
      for (const item of await readdir(dir, { withFileTypes: true })) {
        if (!item.isFile() || !media.has(path.extname(item.name))) continue;
        const content = await readFile(path.join(dir, item.name));
        archive.public.set('/' + area + '/' + item.name, payload(item.name, content));
      }
    }
    archive.public.set('/', archive.public.get('/desk/index.html'));
    const specimen = await readFile(path.join(directory, 'specimen.json'));
    archive.public.set('/specimen.json', payload('specimen.json', specimen));
    for (const asset of archive.manifest.graph.byId.values()) {
      const content = await readFile(path.join(directory, 'chunks', asset.file));
      if (content.byteLength !== asset.bytes) {
        throw new Error('Built module size mismatch for ' + asset.id);
      }
      archive.chunks.set(asset.file, payload(asset.file, content));
    }
    return archive;
  }

  constructor(document) {
    this.manifest = new ArchiveManifest(document);
    this.document = document;
    this.public = new Map();
    this.chunks = new Map();
  }

  staticResource(pathname) {
    return this.public.get(pathname) ?? null;
  }

  chunk(filename) {
    const body = this.chunks.get(filename);
    const asset = this.manifest.graph.byFile.get(filename);
    if (!body || !asset) return null;
    return { body, asset };
  }
}
