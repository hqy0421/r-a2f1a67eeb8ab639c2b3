import { recordsByStation, summarizeRecord } from './station-evidence.e26c56151fa9.mjs';
import { stationsByLine, measurement } from './traverse-math.4149b8391198.mjs';

export function readPage(specimen) {
  const index = recordsByStation(specimen);
  const rows = [];
  let unsupported = 0;
  for (const [line, stations] of stationsByLine(specimen.stations)) {
    for (const point of stations) {
      const summary = summarizeRecord(index.get(point.id));
      if (!summary.references) unsupported++;
      rows.push([
        point.id, line, point.name,
        measurement(point.east, 2),
        measurement(point.north, 2),
        summary.references, summary.first,
      ]);
    }
  }
  return {
    summary: 'Plan coordinates and manuscript support for individual traverse pegs.',
    metrics: [
      { label: 'Pegs', value: rows.length },
      { label: 'Without surviving evidence', value: unsupported },
    ],
    sections: [{
      title: 'Register interpretation',
      text: 'The first reference is the earliest recorded slip attached to that station. Blank dates indicate unavailable manuscript support.',
    }],
    tables: [{
      caption: 'Peg plan',
      columns: ['Peg', 'Traverse', 'Name', 'East', 'North', 'Slips', 'First reference'],
      rows,
    }],
  };
}
