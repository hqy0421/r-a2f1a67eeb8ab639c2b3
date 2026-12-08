import { IssuedDirectory } from './reader.mjs';
import { ReadingCursor } from '../navigation/reader.mjs';

export class EditionReadingRoom {
  constructor(archive, edition) {
    if (edition.build !== archive.build) {
      throw new Error('This reading room needs an edition of the current archive');
    }
    this.archive = archive;
    this.directory = new IssuedDirectory(edition);
    this.rows = this.directory.sequence();
    this.active = null;
    this.cursor = null;
  }

  target(path) {
    const page = this.directory.page(path);
    const route = this.archive.tree.get(page.path);
    if (route.entry !== page.entry || route.title !== page.title) {
      throw new Error('Edition page does not match the reading catalogue');
    }
    for (const id of page.imports) {
      const published = this.directory.modules.get(id);
      const local = this.archive.graph.asset(id);
      if (published.file !== local.file || published.bytes !== local.bytes) {
        throw new Error('Edition module does not match the installed catalogue');
      }
    }
    return page;
  }

  frame(path) {
    const leaf = this.target(path);
    const index = this.rows.findIndex(page => page.path === path);
    const lineage = [leaf];
    let parent = leaf.parent;
    while (parent !== null) {
      const page = this.directory.page(parent);
      lineage.unshift(page);
      parent = page.parent;
    }
    return {
      leaf,
      lineage,
      children: this.directory.children(path),
      neighbors: {
        previous: this.rows[index - 1] ?? null,
        next: this.rows[index + 1] ?? null,
        up: lineage.at(-2) ?? null,
      },
    };
  }

  open(path, materialized) {
    const frame = this.frame(path);
    if (materialized.path !== frame.leaf.path) {
      throw new Error('Opened content belongs to a different edition page');
    }
    this.active = {
      ...materialized,
      lineage: frame.lineage,
      children: frame.children,
      neighbors: frame.neighbors,
    };
    this.cursor = new ReadingCursor(this.active);
    return this.active;
  }

  adjacent(direction) {
    if (!this.active) return null;
    return this.active.neighbors[direction]?.path ?? null;
  }
}
