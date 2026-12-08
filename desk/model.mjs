import { ArchiveManifest } from '../catalog/manifest.mjs';
import { readSpecimen } from '../catalog/specimen.mjs';
import { ArchiveLoader } from '../navigation/loader.mjs';
import { AddressHistory } from '../navigation/history.mjs';
import { RouteNavigator } from '../navigation/lifecycle.mjs';
import { materializePage } from '../navigation/reader.mjs';
import { VisitJournal } from '../evidence/journal.mjs';
import { TimingCollector, describeWaterfall } from '../evidence/timings.mjs';
import { PreloadDesk } from '../scheduling/batches.mjs';
import { ReleaseSelection, releaseLimits } from '../release/selection.mjs';
import { EditionReadingRoom } from '../release/reading-room.mjs';
import { DeskConnection } from './transport.mjs';

export class ReadingDesk {
  constructor(window, render) {
    this.window = window;
    this.render = render;
    this.connection = new DeskConnection(window.location.origin);
    this.problem = '';
    this.tab = 'reader';
    this.filter = '';
    this.prefix = '/';
    this.planOptions = { lanes: 2, perPage: 65536, coldBytes: 20000 };
    this.limits = releaseLimits();
    this.decision = null;
    this.issued = null;
    this.editionTurn = 0;
    this.shelf = [];
    this.receipts = [];
    this.busy = false;
    this.frame = null;
  }

  refresh() {
    if (this.frame !== null) return;
    this.frame = this.window.requestAnimationFrame(() => {
      this.frame = null;
      this.render(this);
    });
  }

  fail(error) {
    this.problem = String(error.message ?? error);
    this.refresh();
  }

  async start() {
    const { catalogue, specimen } = await this.connection.connect();
    const manifest = new ArchiveManifest(catalogue);
    this.specimen = readSpecimen(specimen);
    this.manifest = manifest;
    this.journal = new VisitJournal();
    this.timing = new TimingCollector(this.manifest, this.connection.base);
    this.timing.start();
    this.loader = new ArchiveLoader(this.manifest, this.connection.base);
    this.history = new AddressHistory(
      this.window,
      path => this.open(path, 'restore'),
      error => this.fail(error),
    );
    this.reader = new RouteNavigator({
      manifest: this.manifest,
      loader: this.loader,
      history: this.history,
      specimen: this.specimen,
      journal: this.journal,
      changed: () => this.refresh(),
    });
    this.preload = new PreloadDesk(this.manifest, this.loader, () => this.refresh());
    this.selection = new ReleaseSelection(this.manifest.tree);
    await this.reader.start();
    await this.capture();
  }

  async open(path, mode = 'push') {
    this.tab = 'reader';
    this.problem = '';
    const page = await this.reader.open(path, mode);
    await this.capture();
    return page;
  }

  async capture() {
    const rows = await this.connection.receipts();
    // A late snapshot can still show an earlier state for the same request.
    const merged = new Map(this.receipts.map(row => [row.number, row]));
    for (const row of rows) {
      const previous = merged.get(row.number);
      if (!previous || previous.end === null) merged.set(row.number, row);
    }
    this.receipts = [...merged.values()].sort((a, b) => a.number - b.number);
    this.refresh();
  }

  async submitBatch() {
    const current = this.reader.current;
    if (!current) throw new Error('Choose a branch before staging children');
    await this.preload.submit(current.path, this.planOptions);
    await this.capture();
  }

  setTab(tab) {
    if (!['reader', 'staging', 'network', 'release', 'issued'].includes(tab)) {
      throw new Error('Unknown desk section');
    }
    this.tab = tab;
    this.refresh();
  }

  changeSelection(path, branch = null) {
    if (branch === null) this.selection.toggle(path);
    else this.selection.branch(path, branch);
    this.decision = null;
    this.refresh();
  }

  draft() {
    return {
      build: this.manifest.build,
      paths: this.selection.snapshot(),
      limits: { ...this.limits },
      visits: this.journal.snapshot(),
      timings: this.timing.snapshot(),
    };
  }

  async decide(issue) {
    if (this.busy) return;
    const draft = this.draft();
    this.busy = true;
    this.refresh();
    try {
      if (issue) {
        const result = await this.connection.issue(draft);
        this.decision = result.decision;
        if (result.edition) {
          this.issued = new EditionReadingRoom(this.manifest, result.edition);
          this.shelf = await this.connection.editions();
        }
      } else {
        this.decision = await this.connection.review(draft);
      }
      return this.decision;
    } finally {
      this.busy = false;
      this.refresh();
    }
  }

  async consult(id) {
    this.issued = new EditionReadingRoom(this.manifest, await this.connection.edition(id));
    this.refresh();
  }

  async openIssued(path) {
    const room = this.issued;
    if (!room) throw new Error('Select an issued edition first');
    const page = room.target(path);
    const turn = ++this.editionTurn;
    const module = await this.loader.load(page.entry, 'edition');
    if (room !== this.issued || turn !== this.editionTurn) return null;
    const tree = this.manifest.tree;
    const document = materializePage(tree.get(page.path), module, this.specimen, tree);
    room.open(page.path, document);
    this.setTab('issued');
    await this.capture();
    return room.active;
  }

  network() {
    const samples = this.timing.snapshot();
    return {
      samples,
      waterfall: describeWaterfall(samples),
      receipts: this.receipts,
      inventory: this.loader.inventory(),
    };
  }

  dispose() {
    this.history?.dispose();
    this.timing?.dispose();
    if (this.frame !== null) this.window.cancelAnimationFrame(this.frame);
  }
}
