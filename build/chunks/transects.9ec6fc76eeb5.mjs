import { stationsByLine, traceLine, lineStatistics, measurement } from './traverse-math.4149b8391198.mjs';

export function readPage(specimen) {
  const segments = [];
  const index = [];
  let longest = 0;
  for (const [name, points] of stationsByLine(specimen.stations)) {
    const stats = lineStatistics(points);
    index.push([
      name,
      points[0].id,
      points.at(-1).id,
      measurement(stats.direct),
      measurement(stats.sinuosity, 3),
    ]);
    for (const leg of traceLine(points)) {
      longest = Math.max(longest, leg.distance);
      segments.push([
        name,
        leg.from.id,
        leg.to.id,
        measurement(leg.distance, 2),
        measurement(leg.chainage, 2),
      ]);
    }
  }
  return {
    summary: 'Chainage sheets for the measured station sequence on each traverse.',
    metrics: [
      { label: 'Legs', value: segments.length },
      { label: 'Longest leg', value: measurement(longest) + ' m' },
    ],
    sections: [{
      title: 'Chainage convention',
      text: 'Each traverse starts at zero at its first recorded peg. Successive distances use planar coordinates in metres.',
    }],
    tables: [
      {
        caption: 'Station intervals',
        columns: ['Traverse', 'From', 'To', 'Interval (m)', 'Chainage (m)'],
        rows: segments,
      },
      {
        caption: 'Traverse endpoints',
        columns: ['Traverse', 'First', 'Last', 'Direct span (m)', 'Length / span'],
        rows: index,
      },
    ],
  };
}
