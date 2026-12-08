import { chronological, folioLabel, stationIndex } from './source-index.90789122b238.mjs';

export function readPage(specimen) {
  const index = stationIndex(specimen);
  const rows = chronological(specimen.slips).map(slip => {
    const station = index.get(slip.station).station;
    return [
      slip.id,
      slip.date,
      station.name,
      folioLabel(slip),
      slip.witness,
      slip.note,
    ];
  });
  const stations = [...index.values()].map(record => [
    record.station.id,
    record.station.line,
    record.slips.map(slip => slip.id).join(', ') || '—',
    record.witnesses.size,
  ]);
  return {
    summary: 'Dated field references with the original manuscript location for each observation.',
    metrics: [
      { label: 'Citations', value: rows.length },
      { label: 'Referenced stations', value: stations.filter(row => row[3] > 0).length },
    ],
    sections: [{
      title: 'Citation order',
      text: 'Entries follow observation date, volume, leaf and side. The station index lists all slips attached to each peg.',
    }],
    tables: [
      {
        caption: 'Field references',
        columns: ['Slip', 'Date', 'Location', 'Manuscript', 'Witness', 'Note'],
        rows,
      },
      {
        caption: 'Station index',
        columns: ['Station', 'Traverse', 'Slip numbers', 'Witnesses'],
        rows: stations,
      },
    ],
  };
}
