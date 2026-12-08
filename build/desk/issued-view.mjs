import {
  element, heading, note, button, formatBytes, metrics, routeButton, panel,
} from './elements.mjs';
import { readingTable } from './reader-view.mjs';

function editionIndex(room, open) {
  return element('ol', { className: 'tree' },
    room.rows.map(row => element('li', {},
      element('span', { className: 'edition-indent', 'aria-hidden': 'true',
        text: '· '.repeat(row.depth) }),
      routeButton(row, open),
    )),
  );
}

function editionHeader(desk, run) {
  const room = desk.issued;
  const edition = room.directory.edition;
  const open = path => run(() => desk.openIssued(path));
  return panel(
    heading('Published reading room', 1),
    element('div', { className: 'controls' },
      button('Back to release desk', () => desk.setTab('release')),
      element('a', {
        className: 'download',
        href: desk.connection.endpoint('editions/' + edition.edition),
        download: edition.edition + '.json',
        text: 'Download edition manifest',
      }),
    ),
    metrics([
      { label: 'Edition', value: edition.edition },
      { label: 'Published sheets', value: room.rows.length },
      { label: 'Module footprint', value: formatBytes(edition.bytes) },
    ]),
    editionIndex(room, open),
  );
}

function publishedPage(desk, run) {
  const room = desk.issued;
  const page = room.active;
  if (!page) return panel(note('Select a published sheet.'));
  const open = path => run(() => desk.openIssued(path));
  const context = element('nav', { className: 'crumbs', 'aria-label': 'Published catalogue path' },
    page.lineage.map(row => routeButton(row, open)),
  );
  const childList = element('ul', { className: 'tree' },
    page.children.map(row => element('li', {}, routeButton(row, open))),
  );
  const controls = element('div', { className: 'controls' });
  for (const [direction, label] of [
    ['previous', 'Previous published sheet'],
    ['up', 'Published parent'],
    ['next', 'Next published sheet'],
  ]) {
    const target = room.adjacent(direction);
    controls.append(button(label, () => open(target), { disabled: !target }));
  }
  return panel(
    context,
    heading(page.title),
    element('p', { className: 'lead', text: page.summary }),
    metrics(page.metrics),
    page.sections.map(section =>
      element('section', {}, heading(section.title, 3), element('p', { text: section.text })),
    ),
    page.children.length ? childList : null,
    readingTable(room.cursor, () => desk.refresh(), run),
    controls,
  );
}

export function issuedView(desk, run) {
  if (!desk.issued) return panel(note('Publish or select an edition at the release desk.'));
  return element('article', {},
    editionHeader(desk, run),
    publishedPage(desk, run),
  );
}
