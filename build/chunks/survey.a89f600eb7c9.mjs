import { stationsByLine, lineStatistics, measurement } from './traverse-math.4149b8391198.mjs';

export function readPage(specimen) {
  const lines = stationsByLine(specimen.stations);
  const rows = [];
  let total = 0;
  let longest = null;
  for (const [name, stations] of lines) {
    const stats = lineStatistics(stations);
    total += stats.distance;
    if (!longest || stats.distance > longest.distance) {
      longest = { name, distance: stats.distance };
    }
    rows.push([
      name,
      stats.count,
      measurement(stats.distance),
      measurement(stats.low, 2),
      measurement(stats.high, 2),
    ]);
  }
  return {
    summary: 'Horizontal traverses and reduced levels referred to ' + specimen.datum + '.',
    metrics: [
      { label: 'Measured length', value: measurement(total) + ' m' },
      { label: 'Longest traverse', value: longest?.name ?? '—' },
      { label: 'Stations', value: specimen.stations.length },
    ],
    sections: [{
      title: 'Survey method',
      text: 'Traverse distances follow successive plan coordinates. Reduced levels are reported relative to the local vertical datum.',
    }],
    tables: [{
      caption: 'Traverse abstracts',
      columns: ['Traverse', 'Pegs', 'Length (m)', 'Lowest (m)', 'Highest (m)'],
      rows,
    }],
  };
}
