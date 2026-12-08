import { materializePage, ReadingCursor } from './reader.mjs';

export class RouteNavigator {
  constructor({ manifest, loader, history, specimen, journal, changed }) {
    this.manifest = manifest;
    this.loader = loader;
    this.history = history;
    this.specimen = specimen;
    this.journal = journal;
    this.changed = changed;
    this.current = null;
    this.pending = null;
    this.sequence = 0;
    this.cursor = null;
  }

  async open(path, mode = 'push') {
    const tree = this.manifest.tree;
    const route = tree.get(path);
    const visit = this.journal.begin({
      path: route.path,
      from: this.current?.path ?? null,
      mode,
      entry: route.entry,
      initial: this.loader.state(route.entry),
    });
    const ticket = ++this.sequence;
    this.pending = route.path;
    this.changed();
    try {
      const module = await this.loader.load(route.entry, 'read');
      if (ticket !== this.sequence) {
        this.journal.finish(visit, 'superseded');
        return null;
      }
      const page = materializePage(route, module, this.specimen, tree);
      this.history.write(route.path, mode);
      this.current = page;
      this.cursor = new ReadingCursor(page);
      this.journal.finish(visit, 'opened');
      return page;
    } catch (error) {
      this.journal.finish(visit, 'failed', error.message);
      throw error;
    } finally {
      if (ticket === this.sequence) this.pending = null;
      this.changed();
    }
  }

  start() {
    return this.open(this.history.read(), 'replace');
  }

  adjacent(direction) {
    if (!this.current) throw new Error('Open a page first');
    const route = this.current.neighbors[direction];
    if (!route) return Promise.resolve(null);
    return this.open(route.path);
  }
}
