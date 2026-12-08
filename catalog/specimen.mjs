function word(input, label) {
  if (typeof input !== 'string' || !input.trim()) {
    throw new Error('Archive specimen is missing ' + label);
  }
  return input.trim();
}

function measure(input, label) {
  if (!Number.isFinite(input)) {
    throw new Error('Archive specimen has an invalid ' + label);
  }
  return input;
}

function positive(input, label) {
  if (!Number.isSafeInteger(input) || input < 1) {
    throw new Error('Archive specimen has an invalid ' + label);
  }
  return input;
}

export function readSpecimen(input) {
  const ids = new Set();
  const orders = new Map();
  const stations = input.stations.map(data => {
    const id = word(data.id, 'station number');
    const line = word(data.line, 'traverse');
    const order = positive(data.order, 'traverse position');
    if (ids.has(id)) throw new Error('Repeated station ' + id);
    if (!orders.has(line)) orders.set(line, new Set());
    if (orders.get(line).has(order)) throw new Error('Repeated position on ' + line);
    ids.add(id);
    orders.get(line).add(order);
    return Object.freeze({
      id,
      line,
      order,
      name: word(data.name, 'station name'),
      east: measure(data.east, 'easting'),
      north: measure(data.north, 'northing'),
      height: measure(data.height, 'reduced height'),
    });
  });

  const references = new Set();
  const slips = input.slips.map(data => {
    const id = word(data.id, 'slip number');
    if (references.has(id)) throw new Error('Repeated slip ' + id);
    references.add(id);
    if (!ids.has(data.station)) throw new Error('Slip ' + id + ' has no station');
    const date = word(data.date, 'slip date');
    const iso = Date.parse(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(iso) ||
        new Date(iso).toISOString().slice(0, 10) !== date) {
      throw new Error('Slip ' + id + ' has a malformed date');
    }
    if (!['r', 'v'].includes(data.side)) throw new Error('Slip ' + id + ' has an invalid side');
    return Object.freeze({
      id,
      station: data.station,
      date,
      side: data.side,
      volume: word(data.volume, 'volume'),
      leaf: positive(data.leaf, 'leaf number'),
      witness: word(data.witness, 'witness'),
      note: word(data.note, 'slip description'),
    });
  });

  return Object.freeze({
    name: word(input.name, 'collection name'),
    season: word(input.season, 'field season'),
    datum: word(input.datum, 'reduction datum'),
    stations: Object.freeze(stations),
    slips: Object.freeze(slips),
  });
}
