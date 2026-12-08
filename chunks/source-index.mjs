export function groupSlips(slips, key) {
  const result = new Map();
  for (const slip of slips) {
    const value = slip[key];
    if (!result.has(value)) result.set(value, []);
    result.get(value).push(slip);
  }
  return [...result.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function chronological(slips) {
  return slips.slice().sort((a, b) =>
    a.date.localeCompare(b.date) ||
    a.volume.localeCompare(b.volume) ||
    a.leaf - b.leaf ||
    a.side.localeCompare(b.side) ||
    a.id.localeCompare(b.id),
  );
}

export function folioLabel(slip) {
  return slip.volume + ', f. ' + slip.leaf + slip.side;
}

export function folioRange(slips) {
  const leaves = [...new Set(slips.map(row => row.leaf))].sort((a, b) => a - b);
  const runs = [];
  for (const leaf of leaves) {
    const run = runs.at(-1);
    if (run && run.end + 1 === leaf) run.end = leaf;
    else runs.push({ start: leaf, end: leaf });
  }
  const gaps = [];
  for (let i = 1; i < runs.length; i++) {
    gaps.push({ start: runs[i - 1].end + 1, end: runs[i].start - 1 });
  }
  return { leaves, runs, gaps };
}

export function formatRuns(runs) {
  if (!runs.length) return '—';
  return runs.map(run =>
    run.start === run.end ? String(run.start) : run.start + '–' + run.end,
  ).join(', ');
}

export function stationIndex(specimen) {
  const index = new Map();
  for (const station of specimen.stations) {
    index.set(station.id, { station, slips: [], witnesses: new Set() });
  }
  for (const slip of specimen.slips) {
    const record = index.get(slip.station);
    if (!record) throw new Error('Unknown station on ' + slip.id);
    record.slips.push(slip);
    record.witnesses.add(slip.witness);
  }
  return index;
}
