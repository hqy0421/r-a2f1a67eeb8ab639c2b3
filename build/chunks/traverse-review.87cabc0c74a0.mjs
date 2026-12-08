import { stationsByLine, traceLine, measurement } from './traverse-math.4149b8391198.mjs';
import { recordsByStation, summarizeRecord } from './station-evidence.e26c56151fa9.mjs';

export function readPage(specimen) {
  const index = recordsByStation(specimen);
  const unsupported = [];
  const rows = [];
  let covered = 0;
  for (const [name, stations] of stationsByLine(specimen.stations)) {
    for (const leg of traceLine(stations)) {
      const from = summarizeRecord(index.get(leg.from.id));
      const to = summarizeRecord(index.get(leg.to.id));
      if (from.references && to.references) covered++;
      else unsupported.push([name, leg.from.id, leg.to.id]);
      rows.push([
        name,
        leg.from.id,
        leg.to.id,
        measurement(leg.distance, 2),
        from.references,
        to.references,
        from.references && to.references ? 'Both pegs cited' : 'Incomplete',
      ]);
    }
  }
  return {
    summary: 'Manuscript support available at the endpoints of each measured traverse leg.',
    metrics: [
      { label: 'Legs with both endpoints cited', value: covered },
      { label: 'Legs to review', value: unsupported.length },
    ],
    sections: [{
      title: 'Review convention',
      text: 'Support measures the presence of recorded references to both pegs. It does not infer that an entire measurement was transcribed.',
    }],
    tables: [
      { caption: 'Leg support', columns: ['Traverse', 'From', 'To', 'Metres', 'From slips', 'To slips', 'Review'], rows },
      { caption: 'Incomplete legs', columns: ['Traverse', 'From', 'To'], rows: unsupported },
    ],
  };
}
