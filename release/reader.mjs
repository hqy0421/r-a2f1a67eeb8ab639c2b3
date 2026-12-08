export class IssuedDirectory {
  constructor(edition) {
    this.edition = edition;
    this.routes = new Map();
    this.modules = new Map();
    for (const asset of edition.assets) {
      if (this.modules.has(asset.id)) throw new Error('Repeated edition module');
      this.modules.set(asset.id, asset);
    }
    for (const page of edition.navigation) {
      if (this.routes.has(page.path)) throw new Error('Repeated edition path');
      this.routes.set(page.path, page);
    }
    for (const page of this.routes.values()) this.validatePage(page);
  }

  validatePage(page) {
    if (page.parent !== null && !this.routes.has(page.parent)) {
      throw new Error('Unpublished parent of ' + page.path);
    }
    if (!page.imports.includes(page.entry)) {
      throw new Error('Missing edition entry for ' + page.path);
    }
    const listed = new Set(page.imports);
    const reachable = new Set();
    const pending = [page.entry];
    while (pending.length) {
      const id = pending.pop();
      if (reachable.has(id)) continue;
      reachable.add(id);
      const module = this.modules.get(id);
      if (!module || !listed.has(id) || !module.consumers.includes(page.path)) {
        throw new Error('Incomplete edition module ' + id + ' for ' + page.path);
      }
      pending.push(...module.imports);
    }
    if (reachable.size !== listed.size) {
      throw new Error('Unreachable dependency in ' + page.path);
    }
  }

  roots() {
    return this.edition.navigation.filter(page => page.parent === null);
  }

  children(path) {
    return this.edition.navigation.filter(page => page.parent === path);
  }

  page(path) {
    const page = this.routes.get(path);
    if (!page) throw new Error('Page is outside this edition');
    this.validatePage(page);
    return page;
  }

  sequence() {
    const rows = [];
    const seen = new Set();
    const append = (page, depth) => {
      if (seen.has(page.path)) throw new Error('Repeated edition navigation edge');
      seen.add(page.path);
      rows.push({ ...page, depth });
      for (const child of this.children(page.path)) append(child, depth + 1);
    };
    for (const page of this.roots()) append(page, 0);
    if (rows.length !== this.routes.size) throw new Error('Disconnected edition');
    return rows;
  }
}
