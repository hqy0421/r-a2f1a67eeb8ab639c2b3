import { RouteTree } from './tree.mjs';
import { ModuleGraph } from './graph.mjs';

export class ArchiveManifest {
  constructor(document) {
    if (document.format !== 1 || !/^[0-9a-f]{16}$/.test(document.build)) {
      throw new Error('Unsupported catalogue build');
    }
    this.build = document.build;
    this.title = document.title;
    this.tree = new RouteTree(document.routes);
    this.graph = new ModuleGraph(document.assets);
    this.owners = new Map();
    for (const route of this.tree.subtree('/')) {
      for (const id of this.graph.closure(route.entry)) {
        if (!this.owners.has(id)) this.owners.set(id, []);
        this.owners.get(id).push(route.path);
      }
    }
    for (const asset of this.graph.byId.values()) {
      if (!this.owners.has(asset.id)) {
        throw new Error('Unreachable archive module ' + asset.id);
      }
    }
  }

  consumers(id) {
    this.graph.asset(id);
    return [...this.owners.get(id)];
  }

  allocation(paths) {
    const routes = this.tree.inReadingOrder(paths);
    const entries = routes.map(route => route.entry);
    const modules = this.graph.union(entries);
    const rows = modules.map(id => {
      const asset = this.graph.asset(id);
      const consumers = this.consumers(id);
      const selected = routes.filter(route => consumers.includes(route.path));
      return {
        id,
        file: asset.file,
        bytes: asset.bytes,
        pages: selected.map(route => route.path),
        shared: selected.length > 1,
      };
    });
    return {
      routes,
      rows,
      bytes: this.graph.weight(modules),
      sharedBytes: rows.filter(row => row.shared).reduce((sum, row) => sum + row.bytes, 0),
    };
  }

  assetForResource(url, base) {
    const parsed = new URL(url, base);
    const root = new URL(base);
    if (parsed.origin !== root.origin || parsed.search) return null;
    const prefix = root.pathname;
    if (!parsed.pathname.startsWith(prefix)) return null;
    const file = parsed.pathname.slice(prefix.length);
    return this.graph.byFile.get(file) ?? null;
  }

  moduleURL(id, base) {
    const file = this.graph.asset(id).file;
    return new URL(file, base).toString();
  }
}
