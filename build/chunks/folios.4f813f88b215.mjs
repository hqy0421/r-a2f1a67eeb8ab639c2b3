import { groupSlips, folioRange, formatRuns } from './source-index.90789122b238.mjs';

export function readPage(specimen) {
  const coverage = [];
  const leaves = [];
  let repeated = 0;
  let gaps = 0;
  for (const [volume, slips] of groupSlips(specimen.slips, 'volume')) {
    const range = folioRange(slips);
    gaps += range.gaps.reduce((count, run) => count + run.end - run.start + 1, 0);
    coverage.push([volume, formatRuns(range.runs), formatRuns(range.gaps)]);
    for (const leaf of range.leaves) {
      const mentions = slips.filter(row => row.leaf === leaf);
      if (mentions.length > 1) repeated++;
      const sides = [...new Set(mentions.map(row => row.side))].sort();
      leaves.push([
        volume,
        leaf,
        sides.join(' / '),
        mentions.map(row => row.id).join(', '),
      ]);
    }
  }
  return {
    summary: 'Physical leaf concordance with repeated references collated inside each volume.',
    metrics: [
      { label: 'Referenced leaves', value: leaves.length },
      { label: 'Multiply cited leaves', value: repeated },
      { label: 'Interior uncited leaves', value: gaps },
    ],
    sections: [{
      title: 'Range convention',
      text: 'An uncited leaf is an interior gap between surviving references. The register makes no inference beyond those bounds.',
    }],
    tables: [
      { caption: 'Leaf concordance', columns: ['Volume', 'Leaf', 'Sides', 'Slips'], rows: leaves },
      { caption: 'Volume coverage', columns: ['Volume', 'Cited leaves', 'Interior gaps'], rows: coverage },
    ],
  };
}
