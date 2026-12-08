import { planChildren, summarizeBatch } from './plan.mjs';
import { ImportQueue } from './queue.mjs';

export class PreloadDesk {
  constructor(manifest, loader, changed) {
    this.manifest = manifest;
    this.loader = loader;
    this.changed = changed;
    this.history = [];
    this.current = null;
  }

  preview(path, options) {
    return planChildren(this.manifest, this.loader, path, options);
  }

  async submit(path, options) {
    if (this.current) throw new Error('Another child batch is still importing');
    const plan = this.preview(path, options);
    const batch = {
      id: this.history.length + 1,
      plan,
      start: performance.now(),
      finish: null,
      peak: 0,
      jobs: plan.jobs.map(job => ({
        ...job,
        start: null,
        finish: null,
        error: '',
        status: 'waiting',
      })),
    };
    this.current = batch;
    this.history.push(batch);
    const queue = new ImportQueue(
      plan.settings.lanes,
      job => this.loader.load(job.entry, 'children:' + batch.id),
      () => this.changed(),
    );
    for (const job of batch.jobs) queue.enqueue(job);
    try {
      batch.peak = await queue.run();
    } finally {
      batch.finish = performance.now();
      this.current = null;
      this.changed();
    }
    return this.describe(batch);
  }

  describe(batch = this.history.at(-1)) {
    if (!batch) return null;
    return {
      id: batch.id,
      prefix: batch.plan.prefix,
      start: batch.start,
      finish: batch.finish,
      peak: batch.peak,
      estimate: batch.plan.estimate,
      skipped: batch.plan.skipped,
      jobs: batch.jobs.map(job => ({ ...job })),
      ...summarizeBatch(batch),
    };
  }
}
