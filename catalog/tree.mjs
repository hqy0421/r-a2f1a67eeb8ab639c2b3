import { containsPath, parentPath, prefixes, routePath } from './paths.mjs';

function readRoute(input) {
  const path = routePath(input.path);
  if (!input.title?.trim() || !input.entry?.trim()) {
    throw new Error('Incomplete route at ' + path);
  }
  if (!Number.isInteger(input.order) || input.order < 0) {
    throw new Error('Invalid reading order at ' + path);
  }
  return Object.freeze({
    path,
    title: input.title.trim(),
    entry: input.entry,
    order: input.order,
    description: String(input.description ?? ''),
  });
}

function compareRoutes(a, b) {
  return a.order - b.order || a.path.localeCompare(b.path);
}

export class RouteTree {
  constructor(rows) {
    this.routes = new Map();
    this.branches = new Map();
    for (const row of rows) {
      const route = readRoute(row);
      if (this.routes.has(route.path)) {
        throw new Error('Repeated route ' + route.path);
      }
      this.routes.set(route.path, route);
      this.branches.set(route.path, []);
    }
    if (!this.routes.has('/')) {
      throw new Error('Missing catalogue cover');
    }
    for (const route of this.routes.values()) {
      const parent = parentPath(route.path);
      if (parent === null) continue;
      if (!this.branches.has(parent)) {
        throw new Error('Missing parent ' + parent);
      }
      this.branches.get(parent).push(route);
    }
    for (const routes of this.branches.values()) {
      routes.sort(compareRoutes);
      Object.freeze(routes);
    }
  }

  get(path) {
    const key = routePath(path);
    const route = this.routes.get(key);
    if (!route) throw new Error('Unknown catalogue page ' + key);
    return route;
  }

  children(path) {
    return this.branches.get(this.get(path).path);
  }

  lineage(path) {
    return prefixes(this.get(path).path).map(key => this.get(key));
  }

  subtree(path) {
    const root = this.get(path);
    const found = [];
    const walk = route => {
      found.push(route);
      for (const child of this.children(route.path)) walk(child);
    };
    walk(root);
    return found;
  }

  inReadingOrder(paths) {
    const keys = new Set(paths.map(path => this.get(path).path));
    return this.subtree('/').filter(route => keys.has(route.path));
  }

  neighbors(path) {
    const index = this.subtree('/');
    const pos = index.findIndex(route => route.path === this.get(path).path);
    return {
      previous: index[pos - 1] ?? null,
      next: index[pos + 1] ?? null,
      up: this.lineage(path).at(-2) ?? null,
    };
  }

  search(query, prefix = '/') {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return this.subtree(prefix).filter(route => {
      const label = [route.title, route.description, route.path].join(' ').toLowerCase();
      return containsPath(prefix, route.path) && terms.every(term => label.includes(term));
    });
  }
}
