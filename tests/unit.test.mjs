import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ArchiveManifest } from '../catalog/manifest.mjs';
import { containsPath, routePath } from '../catalog/paths.mjs';
import { readSpecimen } from '../catalog/specimen.mjs';
import { VisitJournal } from '../evidence/journal.mjs';
import { inspectDispatch } from '../evidence/dispatch.mjs';
import { matchDeliveries } from '../evidence/receipts.mjs';
import { ArchiveLoader } from '../navigation/loader.mjs';
import { RouteNavigator } from '../navigation/lifecycle.mjs';
import { examineEdition } from '../release/admission.mjs';
import { EditionShelf } from '../release/edition.mjs';
import { EditionReadingRoom } from '../release/reading-room.mjs';
import { PreloadDesk } from '../scheduling/batches.mjs';
import { planChildren, chooseWithinBudget } from '../scheduling/plan.mjs';
import { createDeskServer } from '../server/router.mjs';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const loadJSON = async file => JSON.parse(await readFile(new URL(file, root)));
const document = await loadJSON('build/manifest.json');
const manifest = new ArchiveManifest(document);
const specimen = readSpecimen(await loadJSON('sample/specimen.json'));
const moduleFor = async id => import(new URL('build/chunks/' + manifest.graph.asset(id).file, root));
const target = path => manifest.tree.get(path).entry;
const loopback = 'http://127.0.0.1:4172/runs/sample/chunks/';

function materials(paths) {
  const visits = paths.map((path, i) => ({
    path, entry: target(path), status: 'opened', initial: 'cold', start: i * 10, finish: i * 10 + 5,
  }));
  const assets = manifest.allocation(paths).rows;
  const timings = assets.map(asset => ({
    file: asset.file, id: asset.id, decoded: asset.bytes, start: 1, end: 3,
  }));
  const receipts = assets.map(asset => ({
    file: asset.file, status: 200, finished: true, bytes: asset.bytes,
  }));
  return { visits, timings, receipts };
}

test('route tree uses whole segments, existing parents and reading order', () => {
  assert.equal(routePath('/survey//levels/'), '/survey/levels');
  assert(!containsPath('/survey', '/surveying'));
  assert.deepEqual(manifest.tree.lineage('/survey/levels').map(r => r.path),
    ['/', '/survey', '/survey/levels']);
  assert.equal(manifest.tree.neighbors('/survey/bearings').next.path, '/sources');
  assert.deepEqual(manifest.tree.search('level', '/survey').map(r => r.path), ['/survey/levels']);
  assert.throws(() => new ArchiveManifest({
    ...document, routes: document.routes.filter(row => row.path !== '/survey'),
  }), /Missing parent/);
});

test('emitted byte lengths, closure sharing and real page readers agree', async () => {
  const paths = ['/survey/levels', '/survey/transects', '/sources'];
  const report = manifest.allocation(paths);
  const math = report.rows.find(row => row.id === 'traverse-math');
  assert.deepEqual(math.pages, ['/survey/transects', '/survey/levels']);
  assert.equal(report.sharedBytes, math.bytes);
  for (const asset of report.rows) {
    const built = await readFile(new URL('build/chunks/' + asset.file, root));
    assert.equal(built.length, asset.bytes);
  }
  for (const route of manifest.tree.subtree('/')) {
    const read = await moduleFor(route.entry);
    assert(read.readPage(specimen).tables[0].rows.length > 0);
  }
});

test('loader shares an in-flight import between a batch and foreground', async () => {
  const active = new Map();
  const loader = new ArchiveLoader(manifest, loopback, url =>
    new Promise(resolve => active.set(manifest.assetForResource(url, loopback).id, resolve)),
  );
  const desk = new PreloadDesk(manifest, loader, () => {});
  const work = desk.submit('/survey', { lanes: 2, coldBytes: 2 ** 20 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([...active.keys()], ['transects', 'levels']);
  const joined = loader.load('transects', 'read');
  assert.equal(loader.state('transects'), 'loading');
  active.get('transects')(await moduleFor('transects'));
  assert.equal(await joined, await moduleFor('transects'));
  await new Promise(resolve => setImmediate(resolve));
  assert(active.has('bearings'));
  active.get('bearings')(await moduleFor('bearings'));
  active.get('levels')(await moduleFor('levels'));
  const batch = await work;
  assert.equal(batch.peak, 2);
  assert.equal(batch.complete, true);
  assert.equal(batch.counts.ready, 3);
  assert.equal(loader.inventory().attempts.length, 3);
  assert.equal(desk.preview('/survey').jobs.length, 0);
  // The foreground joined the in-flight transects import: the batch still
  // issued it, but a request the foreground starts first must be booked as
  // reused rather than batch transfer (covered explicitly below).
  assert.deepEqual(batch.ledger.issuedEntries.sort(), ['bearings', 'levels', 'transects']);
  assert.deepEqual(batch.ledger.reusedModules, []);
});

test('a failed background job leaves its lane to the next child', async () => {
  const loader = new ArchiveLoader(manifest, loopback, url => {
    const id = manifest.assetForResource(url, loopback).id;
    if (id === 'citations') throw new Error('Catalogue page is unavailable');
    return moduleFor(id);
  });
  const desk = new PreloadDesk(manifest, loader, () => {});
  const batch = await desk.submit('/sources', { lanes: 1, coldBytes: 2 ** 20 });
  assert.deepEqual(batch.jobs.map(job => job.status), ['failed', 'ready', 'ready']);
  assert.equal(batch.peak, 1);
  assert.equal(loader.state('citations'), 'cold');
});

test('a late page can load without committing the address or opening evidence', async () => {
  let resolveSlow;
  const loader = new ArchiveLoader(manifest, loopback, url => {
    const id = manifest.assetForResource(url, loopback).id;
    if (id === 'levels') return new Promise(resolve => { resolveSlow = resolve; });
    return moduleFor(id);
  });
  const written = [];
  const history = { write: path => written.push(path) };
  const journal = new VisitJournal();
  const nav = new RouteNavigator({
    manifest, specimen, journal, loader, history, changed: () => {},
  });
  const slow = nav.open('/survey/levels');
  await nav.open('/sources/folios');
  resolveSlow(await moduleFor('levels'));
  assert.equal(await slow, null);
  assert.deepEqual(written, ['/sources/folios']);
  assert.deepEqual(journal.snapshot().map(row => row.status), ['superseded', 'opened']);
  assert.equal(nav.current.path, '/sources/folios');
});

test('dispatch lists shared responses once for batch and once per consuming closure', async () => {
  const loader = new ArchiveLoader(manifest, loopback, async url =>
    moduleFor(manifest.assetForResource(url, loopback).id),
  );
  const desk = new PreloadDesk(manifest, loader, () => {});
  await desk.submit('/survey', { coldBytes: 2 ** 20 });
  const batch = desk.history[0];
  const timing = id => ({ id, start: batch.start, end: batch.finish, transfer: 10, decoded: 10 });
  const report = inspectDispatch(batch, manifest.graph,
    [timing('traverse-math'), timing('levels'), timing('cover')], []);
  assert.equal(report.transferred, 20);
  assert.equal(report.jobRows.filter(row => row.observed.includes('traverse-math')).length, 3);
  assert.deepEqual(report.outside, ['cover']);
});

test('admission separates unread pages, incomplete delivery and unique budgets', () => {
  const paths = ['/survey', '/survey/levels'];
  const data = materials(paths);
  const draft = { paths, limits: { bytes: 100000, files: 5 } };
  assert(examineEdition(manifest, draft, data).admitted);
  data.visits.pop();
  data.receipts.splice(data.receipts.findIndex(row =>
    row.file === manifest.graph.asset('traverse-math').file), 1);
  const decisions = examineEdition(manifest, { paths, limits: { bytes: 1, files: 1 } }, data);
  assert.deepEqual(decisions.issues.map(row => row.code),
    ['unconfirmed-module', 'unread-page', 'byte-budget', 'module-budget']);
  assert.equal(matchDeliveries(manifest, data.receipts, data.timings)
    .get('traverse-math').state, 'browser-only');
  assert.equal(new EditionShelf(manifest, 'sample').issue(draft, data).edition, null);
});

test('published reading room consumes the selected navigation and validates dependency ownership', () => {
  const paths = ['/', '/survey/levels', '/sources'];
  const shelf = new EditionShelf(manifest, 'sample');
  const { edition } = shelf.issue({ paths }, materials(paths));
  const room = new EditionReadingRoom(manifest, edition);
  const frame = room.frame('/survey/levels');
  assert.equal(frame.neighbors.up.path, '/');
  assert.equal(frame.neighbors.next.path, '/sources');
  assert.throws(() => room.target('/survey'), /outside/);
  edition.assets.find(row => row.id === 'traverse-math').consumers = [];
  assert.throws(() => new EditionReadingRoom(manifest, edition), /Incomplete edition module/);
  assert.equal(shelf.get('edition-1').assets.find(row => row.id === 'traverse-math').consumers.length, 1);
});

function syntheticManifest(assets, routes) {
  const build = '0123456789abcdef';
  return new ArchiveManifest({ format: 1, build, title: 'Synthetic archive', assets, routes });
}

function asset(id, bytes, imports = []) {
  return { id, file: id + '.aaaaaaaaaaaa.mjs', bytes, imports };
}

function fakeLoader(manifest, { resident = [], active = [], importer } = {}) {
  const loader = new ArchiveLoader(manifest, loopback, importer ?? (async () => ({ readPage() {} })));
  for (const id of resident) {
    loader.resident.add(id);
    // A loaded entry is recorded as ready as well, mirroring a finished import.
    if (manifest.graph.byId.has(id)) loader.ready.set(id, { readPage() {} });
  }
  for (const id of active) loader.active.set(id, new Promise(() => {}));
  return loader;
}

test('cold budget keeps the most children and prefers catalogue order on ties', () => {
  const manifest = syntheticManifest(
    [
      asset('cover', 100),
      asset('big', 3000),
      asset('small-a', 1000),
      asset('small-b', 1000),
      asset('small-c', 1000),
    ],
    [
      { path: '/', entry: 'cover', title: 'Cover', order: 0 },
      { path: '/big', entry: 'big', title: 'Big', order: 1 },
      { path: '/small-a', entry: 'small-a', title: 'Small A', order: 2 },
      { path: '/small-b', entry: 'small-b', title: 'Small B', order: 3 },
      { path: '/small-c', entry: 'small-c', title: 'Small C', order: 4 },
    ],
  );
  const loader = fakeLoader(manifest);
  // Budget 2500: the big page (3000) cannot fit at all, while two small pages
  // (1000 each) can. Even where the big page alone would fill a larger cap,
  // taking two small pages together always wins on page count.
  const plan = planChildren(manifest, loader, '/', { coldBytes: 2500 });
  assert.deepEqual(plan.jobs.map(job => job.path), ['/small-a', '/small-b']);
  assert.deepEqual(plan.skipped.map(row => row.reason), ['cold-budget', 'cold-budget']);
  assert.equal(plan.budget.used, 2000);
  assert.equal(plan.budget.capped, true);
  // At 3000 all three small pages fit together and outrank the lone big page.
  const full = planChildren(manifest, loader, '/', { coldBytes: 3000 });
  assert.deepEqual(full.jobs.map(job => job.path), ['/small-a', '/small-b', '/small-c']);
  assert.ok(full.skipped.some(row => row.path === '/big' && row.reason === 'cold-budget'));
  // A 2900 cap would admit the big page alone (3000 fails) and two small pages
  // (2000): the two-page combination is chosen over the one-page option.
  const pair = planChildren(manifest, loader, '/', { coldBytes: 2900 });
  assert.deepEqual(pair.jobs.map(job => job.path), ['/small-a', '/small-b']);
  assert.equal(pair.jobs.length, 2);
  // Same count everywhere: when only one small page fits, the earliest wins.
  const tight = planChildren(manifest, loader, '/', { coldBytes: 1000 });
  assert.deepEqual(tight.jobs.map(job => job.path), ['/small-a']);
  assert.equal(tight.budget.capped, true);
  // A zero budget selects no cold work.
  assert.equal(planChildren(manifest, loader, '/', { coldBytes: 0 }).jobs.length, 0);
});

test('shared dependencies draw the cold budget once and resident modules are free', () => {
  const manifest = syntheticManifest(
    [
      asset('root-cover', 100),
      asset('shared', 2000),
      asset('page-a', 1000, ['shared']),
      asset('page-b', 1000, ['shared']),
    ],
    [
      { path: '/', entry: 'root-cover', title: 'Cover', order: 0 },
      { path: '/a', entry: 'page-a', title: 'A', order: 1 },
      { path: '/b', entry: 'page-b', title: 'B', order: 2 },
    ],
  );
  const cold = fakeLoader(manifest);
  const plan = planChildren(manifest, cold, '/', { coldBytes: 4000 });
  assert.deepEqual(plan.jobs.map(job => job.path), ['/a', '/b']);
  // shared (2000) + page-a + page-b counted once each, not shared twice.
  assert.equal(plan.estimate, 4000);
  assert.deepEqual(plan.distinct.sort(), ['page-a', 'page-b', 'shared']);
  // With shared already resident it costs nothing: the same pair now needs 2000.
  const warm = fakeLoader(manifest, { resident: ['shared'] });
  const warmPlan = planChildren(manifest, warm, '/', { coldBytes: 2000 });
  assert.deepEqual(warmPlan.jobs.map(job => job.path), ['/a', '/b']);
  assert.equal(warmPlan.estimate, 2000);
  // A fully ready page is skipped as resident and never enters the budget;
  // the remaining cold page is still subject to the cap.
  const ready = fakeLoader(manifest, { resident: ['shared', 'page-a'] });
  const readyPlan = planChildren(manifest, ready, '/', { coldBytes: 500 });
  assert.deepEqual(readyPlan.skipped.map(row => [row.path, row.reason]),
    [['/a', 'resident'], ['/b', 'cold-budget']]);
  assert.deepEqual(readyPlan.jobs.map(job => job.path), []);
  // With enough budget the only remaining cold page is selected.
  const readyFit = planChildren(manifest, ready, '/', { coldBytes: 1000 });
  assert.deepEqual(readyFit.skipped.map(row => [row.path, row.reason]), [['/a', 'resident']]);
  assert.deepEqual(readyFit.jobs.map(job => job.path), ['/b']);
});

test('a foreground request the batch joins is reused, not booked as preload transfer', async () => {
  const active = new Map();
  const loader = new ArchiveLoader(manifest, loopback, url =>
    new Promise(resolve => active.set(manifest.assetForResource(url, loopback).id, resolve)),
  );
  // Foreground opens levels first; its import of levels + traverse-math is in flight.
  const foreground = loader.load('levels', 'read');
  assert.equal(loader.state('levels'), 'loading');
  const desk = new PreloadDesk(manifest, loader, () => {});
  const work = desk.submit('/survey', { lanes: 2, coldBytes: 2 ** 20 });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([...active.keys()].sort(), ['levels', 'transects']);
  // Before completion the real-time view derives a provisional ledger from
  // live loader state: levels stays foreground-joined even mid-flight.
  const interim = inspectDispatch(desk.history[0], manifest.graph, [], [],
    performance.now(), loader);
  assert.equal(interim.rows.find(row => row.id === 'levels').source, 'foreground-joined');
  assert.equal(interim.rows.find(row => row.id === 'transects').source, 'batch-issued');
  assert.equal(interim.ledger.reusedModules.includes('levels'), true);
  active.get('transects')(await moduleFor('transects'));
  active.get('levels')(await moduleFor('levels'));
  await new Promise(resolve => setImmediate(resolve));
  active.get('bearings')(await moduleFor('bearings'));
  await foreground;
  const batch = await work;
  // The batch never issued the levels entry; it joined the foreground promise.
  // traverse-math is still batch-issued: the batch's own transects import pulls
  // it, so only the levels entry itself is genuinely foreground-started.
  assert.deepEqual(batch.ledger.issuedEntries.sort(), ['bearings', 'transects']);
  assert.deepEqual(batch.ledger.reusedModules, ['levels']);
  assert.equal(batch.ledger.reusedBytes, manifest.graph.asset('levels').bytes);
  // Browser timings inside the window are attributed by who started the request.
  const timing = (id, start = batch.start + 1) =>
    ({ id, start, end: start + 4, transfer: 10, decoded: manifest.graph.asset(id).bytes });
  const report = inspectDispatch(desk.history[0], manifest.graph,
    [timing('transects'), timing('bearings'), timing('levels'), timing('traverse-math')], []);
  assert.equal(report.transferred, 30);
  assert.equal(report.reusedTransfer, 10);
  assert.equal(report.rows.find(row => row.id === 'levels').source, 'foreground-joined');
  assert.equal(report.rows.find(row => row.id === 'transects').source, 'batch-issued');
});

test('resident modules at submit appear as resident and do not spend the budget', async () => {
  const loader = new ArchiveLoader(manifest, loopback, async url =>
    moduleFor(manifest.assetForResource(url, loopback).id),
  );
  await loader.load('transects', 'read');
  const desk = new PreloadDesk(manifest, loader, () => {});
  const batch = await desk.submit('/survey', { lanes: 2, coldBytes: 2 ** 20 });
  // The already-open child is skipped as resident and never enters the batch.
  assert.deepEqual(batch.skipped.map(row => [row.path, row.reason]),
    [['/survey/transects', 'resident']]);
  assert.deepEqual(batch.jobs.map(job => job.path),
    ['/survey/levels', '/survey/bearings']);
  // traverse-math was pulled in by the foreground page, so it is resident on
  // submit and costs the batch nothing.
  const resident = batch.ledger.modules.filter(row => row.source === 'resident').map(row => row.id);
  assert.deepEqual(resident, ['traverse-math']);
  // The remaining jobs only add their own entry bytes; the shared math is free.
  assert.equal(batch.ledger.coldBytes,
    manifest.graph.asset('levels').bytes + manifest.graph.asset('bearings').bytes);
  assert.equal(batch.budget.used, batch.ledger.coldBytes);
  assert.equal(batch.ledger.reusedBytes, 0);
});

test('budget selection helper is exhaustive over catalogue order', () => {
  const manifest = syntheticManifest(
    [asset('root', 1), asset('a', 2), asset('b', 2), asset('c', 2)],
    [
      { path: '/', entry: 'root', title: 'Cover', order: 0 },
      { path: '/a', entry: 'a', title: 'A', order: 1 },
      { path: '/b', entry: 'b', title: 'B', order: 2 },
      { path: '/c', entry: 'c', title: 'C', order: 3 },
    ],
  );
  const rows = ['a', 'b', 'c'].map(id => ({ entry: id }));
  assert.deepEqual(chooseWithinBudget(manifest.graph, rows, 5).chosen.map(row => row.entry), ['a', 'b']);
  assert.deepEqual(chooseWithinBudget(manifest.graph, rows, 6).chosen.map(row => row.entry),
    ['a', 'b', 'c']);
  assert.deepEqual(chooseWithinBudget(manifest.graph, rows, 1).chosen, []);
});

test('loopback server validates receipts per session and admits only measured closure', async t => {
  const server = await createDeskServer({ directory: fileURLToPath(new URL('build/', root)) });
  const listening = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await listening;
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const connect = () => fetch(origin + '/runs', { method: 'POST' }).then(r => r.json());
  const a = await connect();
  const b = await connect();
  const path = '/sources/citations';
  const data = materials([path]);
  const submit = (run, action) => fetch(origin + '/runs/' + run.session + '/' + action, {
    method: 'POST',
    body: JSON.stringify({
      build: manifest.build,
      paths: [path],
      visits: data.visits,
      timings: data.timings.map(row => ({ ...row, url: origin + run.base + row.file })),
    }),
  });
  for (const row of data.timings) {
    const response = await fetch(origin + a.base + row.file);
    assert.equal(response.status, 200);
    assert.equal((await response.arrayBuffer()).byteLength, row.decoded);
  }
  assert.equal((await submit(b, 'issue')).status, 409);
  const result = await submit(a, 'issue');
  assert.equal(result.status, 201);
  const { edition } = await result.json();
  const response = await fetch(origin + '/runs/' + a.session + '/editions/' + edition.edition);
  assert.deepEqual(await response.json(), edition);
});
