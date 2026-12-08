function boundedInteger(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error('Invalid ' + label);
  }
  return value;
}

export function preloadOptions(input = {}) {
  return {
    lanes: boundedInteger(input.lanes ?? 2, 1, 4, 'lane count'),
    perPage: boundedInteger(input.perPage ?? 65536, 0, 2 ** 24, 'page limit'),
  };
}

export function planChildren(manifest, loader, path, options) {
  const settings = preloadOptions(options);
  const parent = manifest.tree.get(path);
  const candidates = manifest.tree.children(parent.path);
  const jobs = [];
  const skipped = [];
  for (const route of candidates) {
    const footprint = manifest.graph.footprint(route.entry, loader.resident);
    const state = loader.state(route.entry);
    const row = {
      path: route.path,
      title: route.title,
      entry: route.entry,
      bytes: footprint.bytes,
      missing: footprint.missing,
      state,
    };
    if (state === 'ready') {
      skipped.push({ ...row, reason: 'resident' });
    } else if (footprint.bytes > settings.perPage) {
      skipped.push({ ...row, reason: 'page-limit' });
    } else {
      jobs.push(row);
    }
  }
  const distinct = new Set(jobs.flatMap(job => job.missing));
  return {
    prefix: parent.path,
    settings,
    jobs,
    skipped,
    distinct: [...distinct],
    estimate: manifest.graph.weight(distinct),
  };
}

export function summarizeBatch(batch) {
  const counts = {
    waiting: 0,
    running: 0,
    ready: 0,
    failed: 0,
    skipped: batch.plan.skipped.length,
  };
  let longest = null;
  for (const job of batch.jobs) {
    counts[job.status]++;
    if (job.finish === null) continue;
    const duration = job.finish - job.start;
    if (!longest || duration > longest.duration) {
      longest = { path: job.path, duration };
    }
  }
  return {
    counts,
    longest,
    pending: counts.waiting + counts.running,
    complete: batch.finish !== null,
  };
}
