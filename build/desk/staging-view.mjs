import { preloadOptions } from '../scheduling/plan.mjs';
import { dispatchView } from './dispatch-view.mjs';
import {
  element, heading, note, button, field, table, metrics, formatBytes,
  integerInput, formatTime, form, panel,
} from './elements.mjs';

function batchDetail(batch) {
  if (!batch) return note('No child imports staged yet.');
  const rows = batch.jobs.map(job => [
    job.title,
    job.status,
    formatBytes(job.bytes),
    job.finish === null ? '—' : formatTime(job.finish - job.start),
    job.error || '—',
  ]);
  const status = batch.complete ? 'Completed' : 'Running';
  const budget = batch.budget;
  return panel(
    heading(status + ' batch ' + batch.id),
    note('Branch ' + batch.prefix + ' · ' + batch.counts.ready + ' ready · ' +
      batch.counts.failed + ' failed · ' + batch.counts.skipped + ' skipped'),
    budget ? note('Cold budget · ' + formatBytes(budget.used) + ' issued of ' +
      formatBytes(budget.limit) + (budget.capped ? ' · budget capped the selection' : '')) : null,
    table(['Sheet', 'State', 'Planned', 'Import time', 'Error'], rows, 'Dispatch ledger'),
  );
}

export function stagingView(desk, run) {
  const parent = desk.reader.current;
  if (!parent) return panel(note('Open a branch to inspect its child entries.'));
  const plan = desk.preload.preview(parent.path, desk.planOptions);
  const options = form([
    field('Parallel imports', integerInput('lanes', plan.settings.lanes, 1, 4)),
    field('Maximum bytes per page', integerInput('perPage', plan.settings.perPage, 0, 2 ** 24)),
    field('Cold byte budget', integerInput('coldBytes', plan.settings.coldBytes, 0, 2 ** 28)),
  ], 'Apply limits', data => run(() => {
    desk.planOptions = preloadOptions({
      lanes: Number(data.get('lanes')),
      perPage: Number(data.get('perPage')),
      coldBytes: Number(data.get('coldBytes')),
    });
    desk.refresh();
  }));
  const all = [
    ...plan.jobs.map(job => ({ ...job, outcome: 'queued on submit' })),
    ...plan.skipped.map(job => ({ ...job, outcome: job.reason })),
  ];
  const rows = all.map(job => [
    job.title,
    job.entry,
    job.state,
    job.missing.join(', ') || '—',
    formatBytes(job.bytes),
    job.outcome,
  ]);
  const last = desk.preload.history.at(-1);
  const budget = plan.budget;
  return element('article', {},
    heading('Stage child sheets', 1),
    note('Direct children of ' + parent.title + ' · ' + parent.path),
    metrics([
      { label: 'Eligible', value: plan.jobs.length },
      { label: 'Distinct new modules', value: plan.distinct.length },
      { label: 'Cold module bytes', value: formatBytes(plan.estimate) },
      { label: 'Cold budget left', value: formatBytes(Math.max(0, budget.remaining)) },
      { label: 'Budget cap', value: budget.capped ? 'yes' : 'no' },
    ]),
    options,
    table(['Sheet', 'Entry', 'Local state', 'Cold closure', 'Size', 'Disposition'], rows, 'Dispatch preview'),
    button('Stage children', () => run(() => desk.submitBatch()), {
      'data-action': 'stage',
      disabled: !!desk.preload.current || !plan.jobs.length,
    }),
    batchDetail(desk.preload.describe()),
    last && last.finish !== null ? dispatchView(desk, last) : null,
    ...desk.preload.history.slice(0, -1).reverse().map(batch =>
      element('details', {},
        element('summary', { text: 'Batch ' + batch.id + ' · ' + batch.plan.prefix }),
        batchDetail(desk.preload.describe(batch)),
        dispatchView(desk, batch),
      ),
    ),
  );
}
