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

export function inspectDispatch(batch, graph, timings, receipts, now = performance.now()) {
  const window = { start: batch.start, finish: batch.finish ?? now };
  const listed = new Set(batch.plan.distinct);
  const allClosures = graph.union(batch.jobs.map(job => job.entry));
  const active = new Set(allClosures);
  const samples = timings.filter(row => within(row, window));
  const measured = perModule(samples.filter(row => active.has(row.id)));
  const outside = perModule(samples.filter(row => !active.has(row.id)));
  const server = serverSummary(receipts, active);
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
    observed: measured.get(id) ?? null,
    sessionResponses: server.get(id)?.responses ?? 0,
  }));
  const transferred = [...measured.values()].reduce((sum, row) => sum + row.transfer, 0);
  return {
    complete: batch.finish !== null,
    elapsed: Math.max(0, window.finish - window.start),
    transferred,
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
