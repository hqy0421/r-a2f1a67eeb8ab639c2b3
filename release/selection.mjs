export class ReleaseSelection {
  constructor(tree, initial = ['/']) {
    this.tree = tree;
    this.paths = new Set();
    for (const path of initial) this.paths.add(tree.get(path).path);
    this.revision = 0;
  }

  toggle(path) {
    const key = this.tree.get(path).path;
    if (this.paths.has(key)) this.paths.delete(key);
    else this.paths.add(key);
    this.revision++;
    return this.paths.has(key);
  }

  branch(prefix, include) {
    const routes = this.tree.subtree(prefix);
    const before = this.paths.size;
    for (const route of routes) {
      if (include) this.paths.add(route.path);
      else this.paths.delete(route.path);
    }
    if (this.paths.size !== before) this.revision++;
  }

  coverage(prefix) {
    const routes = this.tree.subtree(prefix);
    const selected = routes.filter(route => this.paths.has(route.path));
    if (!selected.length) return 'none';
    if (selected.length === routes.length) return 'all';
    return 'some';
  }

  snapshot() {
    return this.tree.inReadingOrder([...this.paths]).map(route => route.path);
  }
}

export function releaseLimits(input = {}) {
  const bytes = Number(input.bytes ?? 131072);
  const files = Number(input.files ?? 64);
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 2 ** 26) {
    throw new Error('Choose a positive edition byte budget up to 64 MiB');
  }
  if (!Number.isSafeInteger(files) || files < 1 || files > 512) {
    throw new Error('Choose a module limit between 1 and 512');
  }
  return { bytes, files };
}
