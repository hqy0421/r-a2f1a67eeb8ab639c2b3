import { stationsByLine, traceLine, measurement } from './traverse-math.4149b8391198.mjs';

function compassPoint(angle) {
  if (angle === null) return '—';
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return points[Math.round(angle / 45) % points.length];
}

export function readPage(specimen) {
  const rows = [];
  const counts = new Map();
  for (const [name, stations] of stationsByLine(specimen.stations)) {
    for (const leg of traceLine(stations)) {
      const point = compassPoint(leg.bearing);
      counts.set(point, (counts.get(point) ?? 0) + 1);
      const reverse = leg.bearing === null ? null : (leg.bearing + 180) % 360;
      rows.push([
        name,
        leg.from.id + ' → ' + leg.to.id,
        measurement(leg.bearing),
        measurement(reverse),
        point,
      ]);
    }
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return {
    summary: 'Forward and back azimuths reconstructed from successive field coordinates.',
    metrics: [
      { label: 'Sight lines', value: rows.length },
      { label: 'Commonest sector', value: ranked[0]?.[0] ?? '—' },
    ],
    sections: [{
      title: 'Bearing convention',
      text: 'Azimuth is measured clockwise from grid north. Compass sectors round to the nearest eighth of a turn.',
    }],
    tables: [
      {
        caption: 'Azimuth reductions',
        columns: ['Traverse', 'Sight line', 'Forward (°)', 'Back (°)', 'Sector'],
        rows,
      },
      {
        caption: 'Sector frequency',
        columns: ['Sector', 'Sight lines'],
        rows: ranked,
      },
    ],
  };
}
