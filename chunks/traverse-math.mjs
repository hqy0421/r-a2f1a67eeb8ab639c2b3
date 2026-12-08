export function stationsByLine(stations) {
  const groups = new Map();
  for (const station of stations) {
    if (!groups.has(station.line)) groups.set(station.line, []);
    groups.get(station.line).push(station);
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.order - b.order);
  }
  return groups;
}

export function traceLine(stations) {
  const legs = [];
  let chainage = 0;
  for (let i = 1; i < stations.length; i++) {
    const from = stations[i - 1];
    const to = stations[i];
    const de = to.east - from.east;
    const dn = to.north - from.north;
    const distance = Math.hypot(de, dn);
    const rise = to.height - from.height;
    const angle = (Math.atan2(de, dn) * 180 / Math.PI + 360) % 360;
    chainage += distance;
    legs.push({
      from,
      to,
      distance,
      chainage,
      rise,
      grade: distance ? rise / distance * 100 : null,
      bearing: distance ? angle : null,
    });
  }
  return legs;
}

export function lineStatistics(stations) {
  const legs = traceLine(stations);
  const levels = stations.map(row => row.height);
  const first = stations[0];
  const last = stations.at(-1);
  const distance = legs.at(-1)?.chainage ?? 0;
  const direct = first && last ? Math.hypot(last.east - first.east, last.north - first.north) : 0;
  let ascent = 0;
  let descent = 0;
  for (const leg of legs) {
    if (leg.rise > 0) ascent += leg.rise;
    else descent -= leg.rise;
  }
  return {
    count: stations.length,
    distance,
    direct,
    ascent,
    descent,
    low: levels.length ? Math.min(...levels) : null,
    high: levels.length ? Math.max(...levels) : null,
    sinuosity: direct ? distance / direct : null,
  };
}

export function extremeLeg(legs, score) {
  let best = null;
  for (const leg of legs) {
    const value = score(leg);
    if (value === null || !Number.isFinite(value)) continue;
    if (!best || value > best.value) best = { leg, value };
  }
  return best;
}

export function measurement(value, digits = 1) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}
