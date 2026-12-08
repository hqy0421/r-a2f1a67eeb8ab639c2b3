import { stationsByLine, traceLine, extremeLeg, measurement } from './traverse-math.4149b8391198.mjs';

export function readPage(specimen) {
  const readings = [];
  const slopes = [];
  const allLegs = [];
  for (const [name, points] of stationsByLine(specimen.stations)) {
    const reference = points[0].height;
    for (const point of points) {
      readings.push([
        name,
        point.id,
        measurement(point.height, 2),
        measurement(point.height - reference, 2),
      ]);
    }
    const legs = traceLine(points);
    allLegs.push(...legs);
    for (const leg of legs) {
      slopes.push([
        leg.from.id,
        leg.to.id,
        measurement(leg.rise, 2),
        measurement(leg.grade, 2),
      ]);
    }
  }
  const steepest = extremeLeg(allLegs, leg => leg.grade === null ? null : Math.abs(leg.grade));
  return {
    summary: 'Height differences along successive pegs, reduced to ' + specimen.datum + '.',
    metrics: [
      { label: 'Readings', value: readings.length },
      { label: 'Steepest gradient', value: measurement(steepest?.value, 2) + '%' },
    ],
    sections: [{
      title: 'Reference',
      text: 'Relative height resets at the first peg of each traverse. A positive gradient climbs in the recorded direction.',
    }],
    tables: [
      {
        caption: 'Reduced levels',
        columns: ['Traverse', 'Peg', 'Elevation (m)', 'Relative (m)'],
        rows: readings,
      },
      {
        caption: 'Gradient book',
        columns: ['From', 'To', 'Rise (m)', 'Gradient (%)'],
        rows: slopes,
      },
    ],
  };
}
