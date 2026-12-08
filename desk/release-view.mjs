import { releaseLimits } from '../release/selection.mjs';
import { explainIssue } from '../release/admission.mjs';
import {
  element, heading, note, button, field, table, metrics, formatBytes,
  form, panel, integerInput,
} from './elements.mjs';

function selectionForm(desk) {
  const list = element('ul', { className: 'selection' });
  for (const route of desk.manifest.tree.subtree('/')) {
    const checked = desk.selection.paths.has(route.path);
    const control = element('input', {
      type: 'checkbox',
      checked,
      disabled: desk.busy,
      'data-select': route.path,
      onchange: () => desk.changeSelection(route.path),
    });
    const label = element('label', {}, control, route.title);
    const branch = desk.manifest.tree.children(route.path).length > 0;
    const complete = desk.selection.coverage(route.path) === 'all';
    list.append(element('li', {},
      label,
      branch ? button(complete ? 'Remove branch' : 'Include branch',
        () => desk.changeSelection(route.path, !complete), { disabled: desk.busy },
      ) : null,
    ));
  }
  return list;
}

function decisionPanel(decision) {
  if (!decision) return null;
  const problems = element('ul', { className: 'issues' });
  for (const issue of decision.issues) {
    problems.append(element('li', { text: explainIssue(issue) }));
  }
  const pages = decision.pages.map(page => [
    page.path,
    page.count,
    page.confirmed + ' / ' + page.dependencies,
    formatBytes(page.bytes),
  ]);
  const assets = decision.assets.map(asset => [
    asset.id,
    formatBytes(asset.bytes),
    asset.pages.join(' · '),
  ]);
  return panel(
    heading(decision.admitted ? 'Admission passed' : 'Edition held'),
    problems,
    table(['Page', 'Opened', 'Confirmed modules', 'Closure'], pages, 'Selected catalogue'),
    table(['Module', 'Size', 'Required by'], assets, 'Delivery allocation'),
  );
}

function publishedPanel(desk, run) {
  if (!desk.shelf.length) return null;
  const cards = desk.shelf.map(item => button(
    item.id + ' · ' + item.pages + ' sheets',
    () => run(() => desk.consult(item.id)),
  ));
  const content = [heading('Issued editions'), element('div', { className: 'controls' }, cards)];
  if (desk.issued) {
    const edition = desk.issued.directory.edition;
    const rows = desk.issued.rows.map(page => [
      button(page.title, () => run(() => desk.openIssued(page.path))),
      page.parent ?? 'Top level',
      page.imports.join(', '),
    ]);
    content.push(
      table(['Sheet', 'Published parent', 'Delivered modules'], rows, edition.edition),
      element('a', {
        className: 'download',
        href: desk.connection.endpoint('editions/' + edition.edition),
        download: edition.edition + '.json',
        text: 'Download edition manifest',
      }),
    );
  }
  return panel(...content);
}

export function releaseView(desk, run) {
  const paths = desk.selection.snapshot();
  const allocation = desk.manifest.allocation(paths);
  const limits = form([
    field('Edition byte budget', integerInput('bytes', desk.limits.bytes, 1, 2 ** 26)),
    field('Module limit', integerInput('files', desk.limits.files, 1, 512)),
  ], 'Apply budget', data => run(() => {
    desk.limits = releaseLimits({ bytes: data.get('bytes'), files: data.get('files') });
    desk.decision = null;
    desk.refresh();
  }), { disabled: desk.busy });
  return element('article', {},
    heading('Issue a reading edition', 1),
    metrics([
      { label: 'Selected sheets', value: paths.length },
      { label: 'Unique modules', value: allocation.rows.length },
      { label: 'Edition bytes', value: formatBytes(allocation.bytes) },
      { label: 'Shared bytes', value: formatBytes(allocation.sharedBytes) },
    ]),
    selectionForm(desk),
    limits,
    element('div', { className: 'controls' },
      button('Check admission', () => run(() => desk.decide(false)), {
        disabled: desk.busy, 'data-action': 'review',
      }),
      button('Issue edition', () => run(() => desk.decide(true)), {
        disabled: desk.busy, 'data-action': 'issue',
      }),
    ),
    decisionPanel(desk.decision),
    publishedPanel(desk, run),
  );
}
