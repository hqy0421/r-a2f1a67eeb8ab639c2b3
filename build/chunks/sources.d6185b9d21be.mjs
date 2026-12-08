import { groupSlips, chronological, folioRange, formatRuns } from './source-index.90789122b238.mjs';

export function readPage(specimen) {
  const volumes = groupSlips(specimen.slips, 'volume');
  const rows = [];
  let leafCount = 0;
  for (const [volume, slips] of volumes) {
    const coverage = folioRange(slips);
    leafCount += coverage.leaves.length;
    const dated = chronological(slips);
    rows.push([
      volume,
      slips.length,
      formatRuns(coverage.runs),
      dated[0].date,
      dated.at(-1).date,
    ]);
  }
  return {
    summary: 'Catalogue of manuscript source slips for the ' + specimen.name + ' survey.',
    metrics: [
      { label: 'Field slips', value: specimen.slips.length },
      { label: 'Volumes', value: volumes.length },
      { label: 'Cited leaves', value: leafCount },
    ],
    sections: [{
      title: 'Physical references',
      text: 'Each reference records a volume, leaf and side. Several slips may cite the same manuscript leaf.',
    }],
    tables: [{
      caption: 'Volume register',
      columns: ['Volume', 'Slips', 'Leaves cited', 'Earliest', 'Latest'],
      rows,
    }],
  };
}
