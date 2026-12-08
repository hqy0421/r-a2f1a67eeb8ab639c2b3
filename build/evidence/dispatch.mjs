function within(row, window) {
  return row.start >= window.start && row.start < window.finish;
}

function serverSummary(receipts, ids) {
  const complete = new Map();
  for (const row of receipts) {
    if (!ids.has(row.id) || !row.finished || row.status !== 200) continue;
    const data = complete.get(row.id) ?? { responses: 0, bytes: 0 };
    data.responses++;
    data.bytes += row.bytes;
    complete.set(row.id, data);
  }
  return complete;
}

function perModule(samples) {
  const seen = new Map();
  for (const sample of samples) {
    const data = seen.get(sample.id) ?? {
      id: sample.id,
      count: 0,
      decoded: 0,
      transfer: 0,
      start: sample.start,
      end: sample.end,
    };
    data.count++;
    data.decoded += sample.decoded;
    data.transfer += sample.transfer;
    data.start = Math.min(data.start, sample.start);
    data.end = Math.max(data.end, sample.end);
    seen.set(sample.id, data);
  }
  return seen;
}

// While a batch is still running its final ledger does not exist yet. Derive a
// provisional one from live loader state so in-flight foreground joins are not
// mislabelled in the real-time view.
function interimLedger(batch, graph, loader) {
  if (batch.ledger) return batch.ledger;
  if (!loader) return null;
  const closure = graph.union(batch.jobs.map(job => job.entry));
  const issued = new Set(batch.issuedEntries ?? []);
  const issuedModules = new Set(graph.union([...issued]));
  const modules = closure.map(id => {
    let source = 'batch-issued';
    if (loader.resident.has(id) || (batch.residentAtSubmit ?? []).includes(id)) {
      source = 'resident';
    } else if (!issuedModules.has(id) && loader.active.has(id)) {
      source = 'foreground-joined';
    }
    return { id, source, planned: true, bytes: graph.asset(id).bytes };
  });
  const sum = source => modules.filter(row => row.source === source)
    .reduce((total, row) => total + row.bytes, 0);
  return {
    modules,
    budget: batch.plan.budget,
    coldBytes: sum('batch-issued'),
    reusedBytes: sum('foreground-joined'),
    reusedModules: modules.filter(row => row.source === 'foreground-joined').map(row => row.id),
  };
}

export function inspectDispatch(batch, graph, timings, receipts, now = performance.now(), loader = null) {
  const window = { start: batch.start, finish: batch.finish ?? now };
  const listed = new Set(batch.plan.distinct);
  const allClosures = graph.union(batch.jobs.map(job => job.entry));
  const activeLedger = interimLedger(batch, graph, loader);
  // The ledger records who actually caused each cold request. A module the
  // foreground requested before the batch joined it is reused, not transferred
  // on the batch's behalf, and so cannot be booked against its cold budget.
  const ledger = new Map((activeLedger?.modules ?? []).map(row => [row.id, row.source]));
  const batchIssued = new Set(
    (activeLedger?.modules ?? []).filter(row => row.source === 'batch-issued').map(row => row.id),
  );
  const samples = timings.filter(row => within(row, window));
  const measured = perModule(samples.filter(row => batchIssued.has(row.id)));
  const joined = perModule(samples.filter(row =>
    ledger.get(row.id) === 'foreground-joined',
  ));
  const resident = new Set(
    (activeLedger?.modules ?? []).filter(row => row.source === 'resident').map(row => row.id),
  );
  const outside = perModule(samples.filter(row =>
    !ledger.has(row.id),
  ));
  const server = serverSummary(receipts, new Set(allClosures));
  const jobRows = batch.jobs.map(job => {
    const closure = graph.closure(job.entry);
    const observed = closure.filter(id => measured.has(id));
    return {
      path: job.path,
      scheduled: job.missing.length,
      observed,
      estimated: job.bytes,
      browserBytes: observed.reduce((sum, id) => sum + measured.get(id).decoded, 0),
    };
  });
  const rows = allClosures.map(id => ({
    id,
    planned: listed.has(id),
    source: ledger.get(id) ?? 'outside',
    observed: measured.get(id) ?? joined.get(id) ?? null,
    reused: joined.has(id),
    resident: resident.has(id),
    sessionResponses: server.get(id)?.responses ?? 0,
  }));
  const transferred = [...measured.values()].reduce((sum, row) => sum + row.transfer, 0);
  const reusedTransfer = [...joined.values()].reduce((sum, row) => sum + row.transfer, 0);
  return {
    complete: batch.finish !== null,
    elapsed: Math.max(0, window.finish - window.start),
    transferred,
    reusedTransfer,
    ledger: activeLedger,
    rows,
    jobRows,
    outside: [...outside.keys()],
    plannedNotSeen: rows.filter(row => row.planned && !row.observed).length,
  };
}

export function inspectAttempts(attempts, timings, graph) {
  const rows = [];
  for (const attempt of attempts) {
    const ids = new Set(graph.closure(attempt.entry));
    const samples = timings.filter(row =>
      ids.has(row.id) && row.start >= attempt.start &&
      (attempt.finish === null || row.start <= attempt.finish),
    );
    const requested = new Set(samples.map(row => row.id));
    rows.push({
      ...attempt,
      requested: [...requested],
      requestedBytes: samples.reduce((sum, row) => sum + row.decoded, 0),
    });
  }
  return rows;
}
