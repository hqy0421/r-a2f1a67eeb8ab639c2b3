import { groupSlips, chronological, stationIndex } from './source-index.90789122b238.mjs';

export function readPage(specimen) {
  const people = groupSlips(specimen.slips, 'witness');
  const rows = [];
  for (const [name, slips] of people) {
    const dated = chronological(slips);
    rows.push([
      name,
      slips.length,
      new Set(slips.map(row => row.station)).size,
      new Set(slips.map(row => row.volume)).size,
      dated[0].date,
      dated.at(-1).date,
    ]);
  }
  const concordance = [];
  for (const record of stationIndex(specimen).values()) {
    if (record.witnesses.size < 2) continue;
    concordance.push([
      record.station.name,
      [...record.witnesses].sort().join(' · '),
      chronological(record.slips).map(row => row.id).join(', '),
    ]);
  }
  return {
    summary: 'Witnesses grouped by field station and the volumes in which they recorded observations.',
    metrics: [
      { label: 'Individuals', value: people.length },
      { label: 'Multi-witness stations', value: concordance.length },
    ],
    sections: [{
      title: 'Concordance',
      text: 'Stations enter the concordance when at least two named observers recorded them. Repeated slips by one observer count once.',
    }],
    tables: [
      {
        caption: 'Witness register',
        columns: ['Witness', 'Slips', 'Stations', 'Volumes', 'First date', 'Last date'],
        rows,
      },
      {
        caption: 'Independent accounts',
        columns: ['Station', 'Witnesses', 'Slips'],
        rows: concordance,
      },
    ],
  };
}
