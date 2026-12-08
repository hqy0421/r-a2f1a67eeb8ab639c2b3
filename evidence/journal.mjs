const outcomes = new Set(['opened', 'failed', 'superseded']);

export class VisitJournal {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.rows = [];
  }

  begin({ path, from, mode, entry, initial }) {
    const row = {
      seq: this.rows.length + 1,
      path,
      from,
      mode,
      entry,
      initial,
      status: 'pending',
      start: this.now(),
      finish: null,
      reason: '',
    };
    this.rows.push(row);
    return row.seq;
  }

  finish(seq, status, reason = '') {
    const row = this.rows[seq - 1];
    if (!row || row.status !== 'pending') {
      throw new Error('Visit has already ended');
    }
    if (!outcomes.has(status)) throw new Error('Unknown visit outcome');
    row.status = status;
    row.finish = this.now();
    row.reason = String(reason);
    return { ...row };
  }

  snapshot() {
    return this.rows.map(row => ({ ...row }));
  }
}

export function reviewVisits(rows, manifest) {
  const pages = new Map();
  const transitions = [];
  for (const row of rows) {
    const route = manifest.tree.get(row.path);
    if (route.entry !== row.entry || row.status !== 'opened') continue;
    if (!Number.isFinite(row.start) || !Number.isFinite(row.finish)) continue;
    if (row.start < 0 || row.finish < row.start) continue;
    const record = pages.get(route.path) ?? {
      path: route.path,
      count: 0,
      cold: 0,
      reused: 0,
      joined: 0,
      longest: 0,
      last: 0,
    };
    record.count++;
    if (row.initial === 'ready') record.reused++;
    if (row.initial === 'loading') record.joined++;
    if (row.initial === 'cold') record.cold++;
    record.longest = Math.max(record.longest, row.finish - row.start);
    record.last = Math.max(record.last, row.finish);
    pages.set(route.path, record);
    transitions.push({
      from: row.from,
      to: row.path,
      duration: row.finish - row.start,
      mode: row.mode,
    });
  }
  return { pages, transitions };
}
