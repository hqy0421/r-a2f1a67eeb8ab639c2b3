import {
  element, heading, note, button, routeButton, field, table, metrics, form, panel,
} from './elements.mjs';

export function readingTable(cursor, refresh, run) {
  const view = cursor.window();
  if (!view) return note('No transcribed table on this page.');
  const select = element('select', {
    name: 'table',
    onchange(event) {
      cursor.select(Number(event.target.value));
      refresh();
    },
  });
  for (const [index, data] of cursor.document.tables.entries()) {
    select.append(element('option', { value: index, text: data.caption }));
  }
  select.value = String(cursor.table);
  const search = form([
    field('Table', select),
    field('Find rows', element('input', { name: 'query', value: cursor.query, type: 'search' })),
  ], 'Find', data => {
    cursor.find(String(data.get('query')));
    refresh();
  });
  const turn = direction => run(() => {
    cursor.turn(direction);
    refresh();
  });
  return panel(
    search,
    table(view.columns, view.rows, view.caption),
    element('div', { className: 'pager' },
      button('Previous rows', () => turn(-1), { disabled: !view.previous }),
      note('Page ' + view.current + ' of ' + view.pages + ' · ' + view.count + ' rows'),
      button('Next rows', () => turn(1), { disabled: !view.next }),
    ),
  );
}

export function readerView(desk, run) {
  const page = desk.reader.current;
  if (!page) return panel(note('Opening the catalogue…'));
  const open = path => run(() => desk.open(path));
  const lineage = element('nav', { className: 'crumbs', 'aria-label': 'Catalogue path' });
  for (const route of page.lineage) {
    lineage.append(routeButton(route, open));
  }
  const text = page.sections.map(section =>
    element('section', {}, heading(section.title, 3), element('p', { text: section.text })),
  );
  const directions = element('div', { className: 'controls' });
  for (const [key, title] of [['previous', 'Previous sheet'], ['up', 'Parent'], ['next', 'Next sheet']]) {
    const route = page.neighbors[key];
    directions.append(button(title, () => run(async () => {
      await desk.reader.adjacent(key);
      await desk.capture();
    }), { disabled: !route, title: route?.path ?? '' }));
  }
  const children = page.children.map(route => element('li', {},
    routeButton(route, open),
    note(route.description),
  ));
  return element('article', {},
    lineage,
    heading(page.title, 1),
    element('p', { className: 'lead', text: page.summary }),
    metrics(page.metrics),
    ...text,
    children.length ? element('ul', { className: 'cards' }, children) : null,
    readingTable(desk.reader.cursor, () => desk.refresh(), run),
    directions,
  );
}

export function catalogueNav(desk, run) {
  const tree = desk.manifest.tree;
  const options = tree.subtree('/').filter(route => tree.children(route.path).length);
  const prefix = element('select', { name: 'prefix', 'aria-label': 'Search branch' });
  for (const route of options) {
    prefix.append(element('option', { value: route.path, text: route.title }));
  }
  prefix.value = desk.prefix;
  const search = form([
    field('Branch', prefix),
    field('Find a sheet', element('input', { type: 'search', name: 'query', value: desk.filter })),
  ], 'Search', data => {
    desk.prefix = String(data.get('prefix'));
    desk.filter = String(data.get('query'));
    desk.refresh();
  });
  const routes = tree.search(desk.filter, desk.prefix);
  const list = element('ul', { className: 'tree' });
  for (const route of routes) {
    const active = route.path === desk.reader.current?.path;
    const item = element('li', { className: active ? 'current' : '' });
    const link = routeButton(route, path => run(() => desk.open(path)));
    if (active) link.setAttribute('aria-current', 'page');
    item.append(link);
    list.append(item);
  }
  return element('aside', {}, heading('Catalogue'), search, list,
    routes.length ? null : note('No matching sheets.'),
  );
}
