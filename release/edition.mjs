import { examineEdition } from './admission.mjs';

export function compileEdition(manifest, decision, identity) {
  if (!decision.admitted || decision.build !== manifest.build) {
    throw new Error('An admitted decision for this build is required');
  }
  const allowed = new Set(decision.pages.map(page => page.path));
  const navigation = decision.pages.map(page => {
    const ancestors = manifest.tree.lineage(page.path).slice(0, -1).reverse();
    const parent = ancestors.find(route => allowed.has(route.path));
    return {
      path: page.path,
      title: page.title,
      entry: page.entry,
      parent: parent?.path ?? null,
      imports: [...manifest.graph.closure(page.entry)],
    };
  });
  return {
    format: 1,
    edition: identity.id,
    issued: identity.time,
    build: manifest.build,
    session: identity.session,
    navigation,
    assets: decision.assets.map(asset => ({
      id: asset.id,
      file: asset.file,
      bytes: asset.bytes,
      consumers: [...asset.pages],
      imports: [...manifest.graph.asset(asset.id).imports],
    })),
    bytes: decision.bytes,
    evidence: { ...decision.evidence },
    limits: { ...decision.limits },
  };
}

export class EditionShelf {
  constructor(manifest, session) {
    this.manifest = manifest;
    this.session = session;
    this.editions = new Map();
  }

  issue(draft, materials) {
    const decision = examineEdition(this.manifest, draft, materials);
    if (!decision.admitted) return { decision, edition: null };
    const id = 'edition-' + (this.editions.size + 1);
    const edition = compileEdition(this.manifest, decision, {
      id,
      session: this.session,
      time: new Date().toISOString(),
    });
    this.editions.set(id, edition);
    return { decision, edition: structuredClone(edition) };
  }

  get(id) {
    const edition = this.editions.get(id);
    if (!edition) throw new Error('Unknown edition ' + id);
    return structuredClone(edition);
  }

  list() {
    return [...this.editions.values()].map(edition => ({
      id: edition.edition,
      issued: edition.issued,
      pages: edition.navigation.length,
      modules: edition.assets.length,
      bytes: edition.bytes,
    }));
  }
}
