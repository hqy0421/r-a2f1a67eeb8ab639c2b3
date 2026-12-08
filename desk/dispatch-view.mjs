import { inspectDispatch } from '../evidence/dispatch.mjs';
import {
  element, heading, note, table, metrics, formatBytes, formatTime, panel,
} from './elements.mjs';

const sourceLabels = {
  'batch-issued': 'Batch request',
  'foreground-joined': 'Foreground first, reused',
  resident: 'Resident on submit',
  outside: 'Outside batch',
};

export function dispatchView(desk, batch) {
  const report = inspectDispatch(
    batch, desk.manifest.graph, desk.timing.snapshot(), desk.receipts,
    performance.now(), desk.loader,
  );
  const modules = report.rows.map(row => [
    row.id,
    sourceLabels[row.source] ?? row.source,
    row.observed?.count ?? 0,
    row.observed ? formatTime(row.observed.start) : '—',
    row.observed ? formatBytes(row.observed.decoded) : '—',
    row.sessionResponses,
  ]);
  const jobs = report.jobRows.map(row => [
    row.path,
    row.scheduled,
    row.observed.join(' · ') || '—',
    formatBytes(row.estimated),
    formatBytes(row.browserBytes),
  ]);
  const overlap = report.outside.length ? note(
    'Other module requests in this browser interval · ' + report.outside.join(' · '),
  ) : null;
  const ledger = report.ledger;
  const budgetMetrics = ledger ? [
    { label: 'Cold bytes issued', value: formatBytes(ledger.coldBytes) },
    { label: 'Reused foreground bytes', value: formatBytes(ledger.reusedBytes) },
    { label: 'Cold budget', value: formatBytes(ledger.budget.limit) },
  ] : [];
  const reuseNote = ledger?.reusedModules.length ? note(
    'Foreground had already requested ' + ledger.reusedModules.join(' · ') +
    '; the batch reused those responses and they are not booked as preload transfer.',
  ) : null;
  return element('details', { className: 'dispatch-evidence' },
    element('summary', { text: 'Inspect module requests for this batch' }),
    panel(
      heading('Batch request evidence', 3),
      metrics([
        { label: 'Dispatch window', value: formatTime(report.elapsed) },
        { label: 'Batch network bytes', value: formatBytes(report.transferred) },
        { label: 'Reused response bytes', value: formatBytes(report.reusedTransfer) },
        { label: 'Planned modules without a new request', value: report.plannedNotSeen },
        ...budgetMetrics,
      ]),
      note('Overlapping imports can share responses. Modules the foreground requested first are reused, never counted as preload transfer.'),
      table(['Module', 'Request source', 'Browser requests', 'First start', 'Decoded', 'Session responses'],
        modules, 'Module evidence'),
      table(['Child page', 'Planned modules', 'Observed modules', 'Planned', 'Closure observed'],
        jobs, 'Page demand'),
      reuseNote,
      overlap,
    ),
  );
}
