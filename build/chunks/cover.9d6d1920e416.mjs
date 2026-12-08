export function readPage(specimen) {
  const byLine = new Map();
  for (const station of specimen.stations) {
    byLine.set(station.line, (byLine.get(station.line) ?? 0) + 1);
  }
  const books = new Set(specimen.slips.map(slip => slip.volume));
  const labels = new Map(specimen.stations.map(row => [row.id, row.line]));
  const citations = new Map();
  for (const slip of specimen.slips) {
    const line = labels.get(slip.station);
    citations.set(line, (citations.get(line) ?? 0) + 1);
  }
  const rows = [...byLine.entries()].map(([line, count]) => [
    line,
    count,
    citations.get(line) ?? 0,
  ]);
  return {
    summary: specimen.name + ' survey and manuscript register, ' + specimen.season + '.',
    metrics: [
      { label: 'Traverses', value: byLine.size },
      { label: 'Stations', value: specimen.stations.length },
      { label: 'Source volumes', value: books.size },
    ],
    sections: [
      { title: 'Survey register', text: 'Follow numbered pegs through plan distance, elevation changes and compass observations.' },
      { title: 'Sources register', text: 'Consult field citations, physical folios and the witness concordance for each station.' },
    ],
    tables: [{
      caption: 'Contents by traverse',
      columns: ['Traverse', 'Stations', 'Field slips'],
      rows,
    }],
  };
}
