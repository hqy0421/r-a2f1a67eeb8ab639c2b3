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
    coldBytes: boundedInteger(input.coldBytes ?? 20000, 0, 2 ** 28, 'cold byte budget'),
  };
}

// Choose the largest group of children whose shared cold closures fit the
// budget. Each row carries its cold (non-resident) modules; shared modules are
// counted once through the running union. Include branches are visited first,
// so at an equal page count the combination earliest in catalogue order is
// kept and later ones are pruned.
export function chooseWithinBudget(graph, rows, budget) {
  const n = rows.length;
  const coldClosures = rows.map(row => row.missing ?? graph.closure(row.entry));
  let best = [];
  const chosen = [];
  const union = new Set();

  function visit(index, count, bytes) {
    if (count + (n - index) <= best.length) return;
    if (index === n) {
      if (count > best.length) best = chosen.slice();
      return;
    }
    const added = [];
    for (const id of coldClosures[index]) {
      if (union.has(id)) continue;
      union.add(id);
      added.push(id);
    }
    const withBytes = bytes + graph.weight(added);
    if (withBytes <= budget) {
      chosen.push(index);
      visit(index + 1, count + 1, withBytes);
      chosen.pop();
    }
    for (const id of added) union.delete(id);
    visit(index + 1, count, bytes);
  }

  visit(0, 0, 0);
  const kept = new Set(best);
  return {
    chosen: best.map(index => rows[index]),
    dropped: rows.filter((_, index) => !kept.has(index)),
  };
}

export function planChildren(manifest, loader, path, options) {
  const settings = preloadOptions(options);
  const parent = manifest.tree.get(path);
  const candidates = manifest.tree.children(parent.path);
  const eligible = [];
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
      eligible.push(row);
    }
  }
  // Ready modules are already resident and never draw on the cold budget.
  const { chosen, dropped } = chooseWithinBudget(manifest.graph, eligible, settings.coldBytes);
  for (const row of dropped) skipped.push({ ...row, reason: 'cold-budget' });
  const jobs = chosen;
  const distinct = new Set(jobs.flatMap(job => job.missing));
  const estimate = manifest.graph.weight(distinct);
  return {
    prefix: parent.path,
    settings,
    jobs,
    skipped,
    distinct: [...distinct],
    estimate,
    budget: {
      limit: settings.coldBytes,
      used: estimate,
      remaining: settings.coldBytes - estimate,
      capped: dropped.length > 0,
    },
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
