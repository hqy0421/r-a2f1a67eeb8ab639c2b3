import { reviewVisits } from './journal.mjs';

function group(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!groups.has(value)) groups.set(value, []);
    groups.get(value).push(row);
  }
  return groups;
}

export function matchDeliveries(manifest, receipts, samples) {
  const server = group(receipts, row => row.file);
  const browser = group(samples, row => row.file);
  const matches = new Map();
  for (const asset of manifest.graph.byId.values()) {
    const deliveries = server.get(asset.file) ?? [];
    const timings = browser.get(asset.file) ?? [];
    const completed = deliveries.filter(row =>
      row.status === 200 && row.finished && row.bytes === asset.bytes,
    );
    const measured = timings.filter(row =>
      row.id === asset.id && row.decoded === asset.bytes &&
      Number.isFinite(row.start) && Number.isFinite(row.end) && row.end >= row.start,
    );
    let state = 'confirmed';
    if (!completed.length && !measured.length) state = 'absent';
    else if (!completed.length) state = 'browser-only';
    else if (!measured.length) state = 'server-only';
    matches.set(asset.id, {
      id: asset.id,
      state,
      responses: completed.length,
      samples: measured.length,
      bytes: completed.reduce((sum, row) => sum + row.bytes, 0),
      first: measured.length ? Math.min(...measured.map(row => row.start)) : null,
      last: measured.length ? Math.max(...measured.map(row => row.end)) : null,
    });
  }
  return matches;
}

export class SessionEvidence {
  constructor(manifest, { visits, timings, receipts }) {
    this.manifest = manifest;
    this.visits = reviewVisits(visits, manifest);
    this.deliveries = matchDeliveries(manifest, receipts, timings);
    this.timings = timings;
    this.receipts = receipts;
  }

  page(path) {
    const route = this.manifest.tree.get(path);
    const dependencies = this.manifest.graph.closure(route.entry);
    const records = dependencies.map(id => this.deliveries.get(id));
    return {
      route,
      visit: this.visits.pages.get(path) ?? null,
      confirmed: records.filter(row => row.state === 'confirmed'),
      missing: records.filter(row => row.state !== 'confirmed'),
      bytes: this.manifest.graph.weight(dependencies),
    };
  }

  totals() {
    const records = [...this.deliveries.values()];
    return {
      opened: this.visits.pages.size,
      confirmed: records.filter(row => row.state === 'confirmed').length,
      unmatched: records.filter(row => row.state.endsWith('-only')).length,
      received: this.receipts.reduce((sum, row) => sum + row.bytes, 0),
      measured: this.timings.reduce((sum, row) => sum + row.decoded, 0),
    };
  }
}
