function nonnegative(value) {
  return Number.isFinite(value) && value >= 0;
}

export function resourceSample(entry, manifest, base) {
  const asset = manifest.assetForResource(entry.name, base);
  if (!asset || entry.entryType !== 'resource') return null;
  const start = entry.startTime;
  const end = entry.responseEnd;
  if (!nonnegative(start) || !nonnegative(end) || end < start) return null;
  return {
    id: asset.id,
    file: asset.file,
    url: entry.name,
    initiator: entry.initiatorType,
    start,
    end,
    firstByte: entry.responseStart,
    encoded: entry.encodedBodySize,
    decoded: entry.decodedBodySize,
    transfer: entry.transferSize,
    protocol: entry.nextHopProtocol || '',
    duration: end - start,
  };
}

export class TimingCollector {
  constructor(manifest, base, performanceAPI = performance) {
    this.manifest = manifest;
    this.base = base;
    this.performance = performanceAPI;
    this.samples = new Map();
    this.observer = null;
  }

  start() {
    this.performance.setResourceTimingBufferSize(4096);
    this.observer = new PerformanceObserver(list => this.ingest(list.getEntries()));
    this.observer.observe({ type: 'resource', buffered: true });
    this.ingest(this.performance.getEntriesByType('resource'));
  }

  ingest(entries) {
    for (const entry of entries) {
      const row = resourceSample(entry, this.manifest, this.base);
      if (!row) continue;
      const key = [row.url, row.start, row.end, row.initiator].join('|');
      this.samples.set(key, row);
    }
  }

  snapshot() {
    if (this.observer) this.ingest(this.observer.takeRecords());
    this.ingest(this.performance.getEntriesByType('resource'));
    return [...this.samples.values()].sort((a, b) => a.start - b.start);
  }

  dispose() {
    this.observer?.disconnect();
    this.observer = null;
  }
}

export function describeWaterfall(samples) {
  if (!samples.length) {
    return { span: 0, longest: null, waiting: 0, transferred: 0, rows: [] };
  }
  const start = Math.min(...samples.map(row => row.start));
  const end = Math.max(...samples.map(row => row.end));
  const span = end - start;
  let longest = samples[0];
  let waiting = 0;
  let transferred = 0;
  const rows = samples.map(sample => {
    if (sample.duration > longest.duration) longest = sample;
    waiting += Math.max(0, sample.firstByte - sample.start);
    transferred += sample.transfer;
    return {
      id: sample.id,
      offset: sample.start - start,
      duration: sample.duration,
      width: span ? sample.duration / span : 0,
      left: span ? (sample.start - start) / span : 0,
    };
  });
  return { span, longest, waiting, transferred, rows };
}
