import { planChildren, summarizeBatch } from './plan.mjs';
import { ImportQueue } from './queue.mjs';

// Explain the cold budget against the requests that actually left this batch.
// Modules already resident when the batch was submitted cost no cold bytes;
// modules requested first by the foreground are only joined in flight and must
// not be booked as batch transfers.
export function buildLedger(batch, graph) {
  const planned = new Set(batch.plan.distinct);
  const closure = new Set(graph.union(batch.jobs.map(job => job.entry)));
  const residentAtSubmit = new Set(batch.residentAtSubmit);
  const issuedEntries = new Set(batch.issuedEntries);
  const issuedModules = new Set(graph.union([...issuedEntries]));
  const modules = [...closure].map(id => {
    let source;
    if (residentAtSubmit.has(id)) source = 'resident';
    else if (issuedModules.has(id)) source = 'batch-issued';
    else source = 'foreground-joined';
    return {
      id,
      source,
      planned: planned.has(id),
      bytes: graph.asset(id).bytes,
    };
  });
  const cold = modules.filter(row => row.source === 'batch-issued');
  const reused = modules.filter(row => row.source === 'foreground-joined');
  return {
    modules,
    issuedEntries: [...issuedEntries],
    coldModules: cold.map(row => row.id),
    reusedModules: reused.map(row => row.id),
    residentModules: modules.filter(row => row.source === 'resident').map(row => row.id),
    coldBytes: cold.reduce((sum, row) => sum + row.bytes, 0),
    reusedBytes: reused.reduce((sum, row) => sum + row.bytes, 0),
    budget: { ...batch.plan.budget },
  };
}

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
    // Snapshot before any batch work is queued: a module found here was already
    // ready and never draws on the cold budget.
    const residentAtSubmit = [...this.loader.resident];
    const plan = this.preview(path, options);
    const batch = {
      id: this.history.length + 1,
      plan,
      start: performance.now(),
      finish: null,
      peak: 0,
      residentAtSubmit,
      // Entries whose import() is actually issued by this batch. A load the
      // foreground started first is joined, not counted as a batch request.
      issuedEntries: [],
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
      job => {
        const already = this.loader.ready.has(job.entry) || this.loader.active.has(job.entry);
        if (!already) batch.issuedEntries.push(job.entry);
        return this.loader.load(job.entry, 'children:' + batch.id);
      },
      () => this.changed(),
    );
    for (const job of batch.jobs) queue.enqueue(job);
    try {
      batch.peak = await queue.run();
    } finally {
      batch.finish = performance.now();
      batch.ledger = buildLedger(batch, this.manifest.graph);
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
      budget: batch.plan.budget,
      ledger: batch.ledger ?? null,
      skipped: batch.plan.skipped,
      jobs: batch.jobs.map(job => ({ ...job })),
      ...summarizeBatch(batch),
    };
  }
}
