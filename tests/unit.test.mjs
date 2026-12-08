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
  const work = desk.submit('/survey', { lanes: 2 });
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
});

test('a failed background job leaves its lane to the next child', async () => {
  const loader = new ArchiveLoader(manifest, loopback, url => {
    const id = manifest.assetForResource(url, loopback).id;
    if (id === 'citations') throw new Error('Catalogue page is unavailable');
    return moduleFor(id);
  });
  const desk = new PreloadDesk(manifest, loader, () => {});
  const batch = await desk.submit('/sources', { lanes: 1 });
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
  await desk.submit('/survey');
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
