import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { EditionShelf } from '../release/edition.mjs';

function checkedRows(rows, limit, name) {
  if (!Array.isArray(rows) || rows.length > limit) {
    throw new Error('Invalid ' + name + ' collection');
  }
  return rows;
}

export class ReadingSession {
  constructor(manifest, id, clock) {
    this.manifest = manifest;
    this.id = id;
    this.clock = clock;
    this.created = this.clock();
    this.lastUse = this.created;
    this.receipts = [];
    this.shelf = new EditionShelf(manifest, id);
  }

  beginDelivery(asset) {
    this.touch();
    const row = {
      number: this.receipts.length + 1,
      id: asset.id,
      file: asset.file,
      start: performance.now(),
      end: null,
      status: null,
      bytes: 0,
      finished: false,
    };
    this.receipts.push(row);
    return (status, bytes, finished) => {
      if (row.end !== null) return;
      row.end = performance.now();
      row.status = status;
      row.bytes = bytes;
      row.finished = finished;
      this.touch();
    };
  }

  touch() {
    this.lastUse = this.clock();
  }

  records() {
    this.touch();
    return this.receipts.map(row => ({ ...row }));
  }

  readSubmission(body, origin) {
    if (!body || body.build !== this.manifest.build) {
      throw new Error('Reading session build differs from the release draft');
    }
    const paths = checkedRows(body.paths, this.manifest.tree.routes.size, 'selected pages');
    if (new Set(paths).size !== paths.length) throw new Error('Repeated selected page');
    for (const path of paths) this.manifest.tree.get(path);
    const visits = checkedRows(body.visits, 10000, 'visits');
    for (const visit of visits) {
      this.manifest.tree.get(visit.path);
      if (!['pending', 'opened', 'superseded', 'failed'].includes(visit.status)) {
        throw new Error('Invalid visit state');
      }
    }
    const samples = checkedRows(body.timings, 10000, 'resource timings');
    const base = origin + '/runs/' + this.id + '/chunks/';
    const timings = samples.filter(sample => {
      const asset = this.manifest.assetForResource(sample.url, base);
      return asset && asset.id === sample.id && asset.file === sample.file;
    });
    return {
      draft: { paths, limits: body.limits },
      materials: { visits, timings, receipts: this.records() },
    };
  }
}

export class SessionLibrary {
  constructor(manifest, {
    clock = () => Date.now(),
    lifetime = 4 * 60 * 60 * 1000,
    capacity = 256,
  } = {}) {
    this.manifest = manifest;
    this.clock = clock;
    this.lifetime = lifetime;
    this.capacity = capacity;
    this.sessions = new Map();
  }

  expire() {
    const threshold = this.clock() - this.lifetime;
    for (const session of this.sessions.values()) {
      if (session.lastUse <= threshold) this.sessions.delete(session.id);
    }
  }

  create() {
    this.expire();
    if (this.sessions.size >= this.capacity) {
      throw new Error('All reading desks are occupied');
    }
    const session = new ReadingSession(this.manifest, randomUUID(), this.clock);
    this.sessions.set(session.id, session);
    return session;
  }

  find(id) {
    this.expire();
    const session = this.sessions.get(id);
    session?.touch();
    return session ?? null;
  }
}
