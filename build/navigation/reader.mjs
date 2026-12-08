function normalizeTable(input) {
  if (!input || !Array.isArray(input.columns) || !Array.isArray(input.rows)) {
    throw new Error('Page reader returned an incomplete table');
  }
  const columns = input.columns.map(column => String(column));
  if (!columns.length) throw new Error('A table needs a heading');
  const rows = input.rows.map(row => {
    if (!Array.isArray(row) || row.length !== columns.length) {
      throw new Error('Archive row has the wrong number of cells');
    }
    return row.map(value => String(value));
  });
  return {
    caption: String(input.caption),
    columns,
    rows,
  };
}

export function materializePage(route, module, specimen, tree) {
  const content = module.readPage(specimen);
  const sections = content.sections.map(section => ({
    title: String(section.title),
    text: String(section.text),
  }));
  return {
    path: route.path,
    title: route.title,
    summary: String(content.summary),
    metrics: content.metrics.map(item => ({
      label: String(item.label),
      value: String(item.value),
    })),
    sections,
    tables: content.tables.map(normalizeTable),
    lineage: tree.lineage(route.path),
    children: tree.children(route.path),
    neighbors: tree.neighbors(route.path),
  };
}

export class ReadingCursor {
  constructor(document) {
    this.document = document;
    this.query = '';
    this.table = 0;
    this.page = 0;
    this.pageSize = 5;
  }

  select(index) {
    if (!Number.isInteger(index) || !this.document.tables[index]) {
      throw new Error('Unknown page table');
    }
    this.table = index;
    this.page = 0;
    this.query = '';
  }

  find(query) {
    this.query = query.trim().toLocaleLowerCase();
    this.page = 0;
  }

  turn(delta) {
    const view = this.window();
    this.page = Math.max(0, Math.min(view.pages - 1, this.page + delta));
  }

  window() {
    const table = this.document.tables[this.table];
    if (!table) return null;
    const rows = table.rows.filter(row => {
      if (!this.query) return true;
      return row.some(cell => cell.toLocaleLowerCase().includes(this.query));
    });
    const pages = Math.max(1, Math.ceil(rows.length / this.pageSize));
    const first = this.page * this.pageSize;
    return {
      caption: table.caption,
      columns: table.columns,
      rows: rows.slice(first, first + this.pageSize),
      count: rows.length,
      pages,
      current: this.page + 1,
      previous: this.page > 0,
      next: this.page + 1 < pages,
    };
  }
}
