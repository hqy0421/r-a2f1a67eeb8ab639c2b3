export function recordsByStation(specimen) {
  const index = new Map();
  for (const station of specimen.stations) {
    index.set(station.id, {
      station,
      dates: new Set(),
      sources: new Map(),
      slips: [],
    });
  }
  for (const slip of specimen.slips) {
    const record = index.get(slip.station);
    if (!record) throw new Error('Unlisted station ' + slip.station);
    record.slips.push(slip);
    record.dates.add(slip.date);
    if (!record.sources.has(slip.volume)) record.sources.set(slip.volume, new Set());
    record.sources.get(slip.volume).add(slip.leaf + slip.side);
  }
  return index;
}

export function summarizeRecord(record) {
  const dates = [...record.dates].sort();
  return {
    first: dates[0] ?? '—',
    last: dates.at(-1) ?? '—',
    references: record.slips.length,
    volumes: record.sources.size,
    leaves: [...record.sources.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

export function referencesFor(record) {
  return [...record.sources].sort(([a], [b]) => a.localeCompare(b)).map(([volume, leaves]) => {
    return volume + ' (' + [...leaves].sort((a, b) =>
      a.localeCompare(b, 'en', { numeric: true }),
    ).join(', ') + ')';
  });
}
