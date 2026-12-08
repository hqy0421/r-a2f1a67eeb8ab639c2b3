function parseAsset(input) {
  if (!/^[a-z][a-z0-9-]*$/.test(input.id)) {
    throw new Error('Invalid module identifier');
  }
  if (!/^[a-z][a-z0-9-]*\.[a-f0-9]{12}\.mjs$/.test(input.file)) {
    throw new Error('Invalid built module name for ' + input.id);
  }
  if (!Number.isSafeInteger(input.bytes) || input.bytes <= 0) {
    throw new Error('Missing byte length for ' + input.id);
  }
  if (!Array.isArray(input.imports) || new Set(input.imports).size !== input.imports.length) {
    throw new Error('Invalid dependencies for ' + input.id);
  }
  return Object.freeze({
    id: input.id,
    file: input.file,
    bytes: input.bytes,
    imports: Object.freeze(input.imports.slice()),
  });
}

export class ModuleGraph {
  constructor(assets) {
    this.byId = new Map();
    this.byFile = new Map();
    this.closures = new Map();
    for (const input of assets) {
      const asset = parseAsset(input);
      if (this.byId.has(asset.id) || this.byFile.has(asset.file)) {
        throw new Error('Conflicting module ' + asset.id);
      }
      this.byId.set(asset.id, asset);
      this.byFile.set(asset.file, asset);
    }
    for (const id of this.byId.keys()) {
      this.resolve(id, new Set());
    }
  }

  asset(id) {
    const asset = this.byId.get(id);
    if (!asset) throw new Error('Unknown module ' + id);
    return asset;
  }

  resolve(id, pending) {
    if (this.closures.has(id)) return this.closures.get(id);
    if (pending.has(id)) throw new Error('Cyclic archive dependency at ' + id);
    const asset = this.asset(id);
    pending.add(id);
    const result = new Set();
    for (const dep of asset.imports) {
      for (const member of this.resolve(dep, pending)) result.add(member);
    }
    pending.delete(id);
    result.add(id);
    const closure = Object.freeze(Array.from(result));
    this.closures.set(id, closure);
    return closure;
  }

  closure(id) {
    this.asset(id);
    return this.closures.get(id);
  }

  union(entries) {
    const result = new Set();
    for (const entry of entries) {
      for (const id of this.closure(entry)) result.add(id);
    }
    return [...result];
  }

  weight(ids) {
    let bytes = 0;
    for (const id of new Set(ids)) {
      bytes += this.asset(id).bytes;
    }
    return bytes;
  }

  footprint(entry, resident) {
    const closure = this.closure(entry);
    const missing = closure.filter(id => !resident.has(id));
    return {
      entry,
      modules: closure.length,
      missing,
      bytes: this.weight(missing),
      total: this.weight(closure),
    };
  }
}
