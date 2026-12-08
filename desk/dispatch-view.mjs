import { inspectDispatch } from '../evidence/dispatch.mjs';
import {
  element, heading, note, table, metrics, formatBytes, formatTime, panel,
} from './elements.mjs';

export function dispatchView(desk, batch) {
  const report = inspectDispatch(
    batch, desk.manifest.graph, desk.timing.snapshot(), desk.receipts,
  );
  const modules = report.rows.map(row => [
    row.id,
    row.planned ? 'Expected on submit' : 'Already resident on submit',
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
  return element('details', { className: 'dispatch-evidence' },
    element('summary', { text: 'Inspect module requests for this batch' }),
    panel(
      heading('Batch request evidence', 3),
      metrics([
        { label: 'Dispatch window', value: formatTime(report.elapsed) },
        { label: 'Observed network bytes', value: formatBytes(report.transferred) },
        { label: 'Planned modules without a new request', value: report.plannedNotSeen },
      ]),
      note('Overlapping imports can share responses. Module totals count each timing once.'),
      table(['Module', 'Cold plan', 'Browser requests', 'First start', 'Decoded', 'Session responses'],
        modules, 'Module evidence'),
      table(['Child page', 'Planned modules', 'Observed modules', 'Planned', 'Closure observed'],
        jobs, 'Page demand'),
      overlap,
    ),
  );
}
