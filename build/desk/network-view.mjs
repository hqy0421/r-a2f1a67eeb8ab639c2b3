import {
  element, heading, note, button, table, metrics, formatBytes, formatTime, panel,
} from './elements.mjs';
import { SessionEvidence } from '../evidence/receipts.mjs';
import { inspectAttempts } from '../evidence/dispatch.mjs';

function timeline(waterfall) {
  const frame = element('div', { className: 'waterfall' });
  for (const row of waterfall.rows) {
    const bar = element('span', { className: 'interval', title: formatTime(row.duration) });
    bar.style.marginLeft = row.left * 100 + '%';
    bar.style.width = row.width * 100 + '%';
    frame.append(element('div', { className: 'water-row' },
      element('span', { text: row.id }),
      element('div', { className: 'track' }, bar),
      element('span', { text: formatTime(row.duration) }),
    ));
  }
  return frame;
}

export function networkView(desk, run) {
  const report = desk.network();
  const visits = desk.journal.snapshot();
  const evidence = new SessionEvidence(desk.manifest, {
    timings: report.samples,
    receipts: report.receipts,
    visits,
  });
  const timingRows = report.samples.map(row => [
    row.id,
    row.initiator,
    formatTime(row.start),
    formatTime(row.firstByte),
    formatTime(row.end),
    formatBytes(row.decoded),
  ]);
  const receiptRows = report.receipts.map(row => [
    row.number,
    row.id,
    row.status ?? 'pending',
    formatBytes(row.bytes),
    formatTime(row.end === null ? null : row.end - row.start),
    evidence.deliveries.get(row.id).state,
  ]);
  const visitRows = visits.map(row => [
    row.seq,
    row.from ?? '—',
    row.path,
    row.mode,
    row.initial,
    row.status,
    formatTime(row.finish === null ? null : row.finish - row.start),
  ]);
  const attempts = inspectAttempts(report.inventory.attempts, report.samples, desk.manifest.graph);
  const importRows = attempts.map(row => [
    row.entry,
    row.reason,
    row.status,
    formatTime(row.start),
    formatTime(row.finish),
    row.requested.join(' · ') || '—',
    formatBytes(row.requestedBytes),
  ]);
  return element('article', {},
    heading('Delivery evidence', 1),
    button('Refresh requests', () => run(() => desk.capture())),
    metrics([
      { label: 'Resource span', value: formatTime(report.waterfall.span) },
      { label: 'Longest response', value: report.waterfall.longest?.id ?? '—' },
      { label: 'Transferred', value: formatBytes(report.waterfall.transferred) },
      { label: 'Resident modules', value: report.inventory.resident.length },
    ]),
    panel(heading('Browser resource intervals'), timeline(report.waterfall)),
    table(['Module', 'Initiator', 'Start', 'First byte', 'End', 'Body'], timingRows, 'Browser resource timing'),
    table(['Request', 'Module', 'HTTP', 'Body', 'Server time', 'Match'], receiptRows, 'Loopback responses'),
    table(['Visit', 'From', 'To', 'History', 'Entry state', 'Result', 'Elapsed'], visitRows, 'Page lifecycle'),
    table(['Entry', 'Requested by', 'Result', 'Start', 'Finish', 'Observed in closure', 'Body'],
      importRows, 'Dynamic imports'),
    note('Browser intervals use the document time origin. Server durations are measured independently.'),
  );
}
