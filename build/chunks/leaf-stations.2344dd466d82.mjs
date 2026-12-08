import { recordsByStation, summarizeRecord, referencesFor } from './station-evidence.e26c56151fa9.mjs';
import { groupSlips } from './source-index.90789122b238.mjs';

export function readPage(specimen) {
  const records = recordsByStation(specimen);
  const rows = [];
  for (const record of records.values()) {
    const summary = summarizeRecord(record);
    rows.push([
      record.station.id,
      summary.volumes,
      summary.leaves,
      referencesFor(record).join('; ') || '—',
      summary.first,
      summary.last,
    ]);
  }
  const byVolume = groupSlips(specimen.slips, 'volume').map(([volume, slips]) => {
    const bySide = new Map();
    for (const slip of slips) {
      const key = slip.leaf + slip.side;
      if (!bySide.has(key)) bySide.set(key, new Set());
      bySide.get(key).add(slip.station);
    }
    const cross = [...bySide.values()].filter(stations => stations.size > 1).length;
    return [volume, bySide.size, cross];
  });
  return {
    summary: 'Inverse concordance of surviving folio sides and cited survey pegs.',
    metrics: [
      { label: 'Indexed pegs', value: rows.length },
      { label: 'Volume cross-references', value: byVolume.length },
    ],
    sections: [{
      title: 'Locator',
      text: 'A leaf side may contain references to multiple stations. The station index preserves the physical volume and side for every locator.',
    }],
    tables: [
      { caption: 'References by peg', columns: ['Peg', 'Volumes', 'Leaf sides', 'Locators', 'First', 'Last'], rows },
      { caption: 'Mixed station sides', columns: ['Volume', 'Leaf sides', 'Sides with multiple pegs'], rows: byVolume },
    ],
  };
}
