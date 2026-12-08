export class ArchiveLoader {
  constructor(manifest, base, importer = url => import(url)) {
    this.manifest = manifest;
    this.base = base;
    this.importer = importer;
    this.ready = new Map();
    this.active = new Map();
    this.resident = new Set();
    this.attempts = [];
  }

  state(entry) {
    if (this.ready.has(entry)) return 'ready';
    if (this.active.has(entry)) return 'loading';
    return 'cold';
  }

  load(entry, reason) {
    this.manifest.graph.asset(entry);
    if (this.ready.has(entry)) {
      return Promise.resolve(this.ready.get(entry));
    }
    if (this.active.has(entry)) {
      return this.active.get(entry);
    }
    const url = this.manifest.moduleURL(entry, this.base);
    const attempt = {
      entry,
      reason,
      start: performance.now(),
      finish: null,
      status: 'loading',
    };
    this.attempts.push(attempt);
    const job = Promise.resolve()
      .then(() => this.importer(url))
      .then(module => {
        if (typeof module.readPage !== 'function') {
          throw new Error('Missing archive page reader for ' + entry);
        }
        this.ready.set(entry, module);
        for (const member of this.manifest.graph.closure(entry)) {
          this.resident.add(member);
        }
        attempt.status = 'ready';
        return module;
      })
      .catch(error => {
        attempt.status = 'failed';
        attempt.message = String(error.message);
        throw error;
      })
      .finally(() => {
        attempt.finish = performance.now();
        this.active.delete(entry);
      });
    this.active.set(entry, job);
    return job;
  }

  inventory() {
    return {
      ready: [...this.ready.keys()],
      active: [...this.active.keys()],
      resident: [...this.resident],
      attempts: this.attempts.map(row => ({ ...row })),
    };
  }
}
