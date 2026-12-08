import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createDeskServer } from '../server/router.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const local = resolve(root, '.local');
const chrome = process.env.CHROMIUM ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
await mkdir(local, { recursive: true });
const profile = await mkdtemp(resolve(local, 'chromium-'));
const server = await createDeskServer({ directory: resolve(root, 'build'), delay: 140 });
server.listen(0, '127.0.0.1');
await once(server, 'listening');

async function until(condition, label, limit = 10000) {
  const started = performance.now();
  do {
    const result = await condition();
    if (result) return result;
    await pause(35);
  } while (performance.now() - started < limit);
  throw new Error('Timed out waiting for ' + label);
}

class Connection {
  constructor(socket) {
    this.socket = socket;
    this.sequence = 0;
    this.pending = new Map();
    this.events = [];
    socket.onmessage = event => {
      const message = JSON.parse(event.data);
      if (!message.id) {
        this.events.push(message);
        return;
      }
      const promise = this.pending.get(message.id);
      if (!promise) return;
      this.pending.delete(message.id);
      clearTimeout(promise.timeout);
      if (message.error) promise.reject(new Error(JSON.stringify(message.error)));
      else promise.resolve(message.result);
    };
  }
  send(method, params = {}) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Chrome did not answer ' + method));
      }, 10000);
      this.pending.set(id, { resolve, reject, timeout });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression, returnByValue: true, awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    }
    return result.result?.value;
  }
  click(selector) {
    return this.evaluate(`(() => {
      const node = document.querySelector(${JSON.stringify(selector)});
      if (!node) throw new Error('Missing control: ' + ${JSON.stringify(selector)});
      if (node.disabled) throw new Error('Control is disabled');
      node.click();
      return true;
    })()`);
  }
  text(selector, fragment) {
    const expression = `document.querySelector(${JSON.stringify(selector)})?.textContent.includes(${JSON.stringify(fragment)})`;
    return until(() => this.evaluate(expression), fragment);
  }
}

let socket;
const processHandle = spawn(chrome, [
  '--headless=new', '--disable-background-networking', '--disable-component-update',
  '--no-first-run', '--no-default-browser-check', '--remote-debugging-address=127.0.0.1',
  '--remote-debugging-port=0', '--user-data-dir=' + profile, '--window-size=1440,1060',
  'about:blank',
], { windowsHide: true, stdio: 'ignore' });
let launchError;
processHandle.once('error', error => { launchError = error; });
try {
  const debugPort = await until(async () => {
    if (launchError) throw launchError;
    if (processHandle.exitCode !== null) throw new Error('Chrome exited on startup');
    const content = await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8').catch(error => {
      if (error.code === 'ENOENT') return '';
      throw error;
    });
    return content.split('\n')[0].trim();
  }, 'Chrome debugging port');
  const debugging = 'http://127.0.0.1:' + debugPort;
  const targets = await fetch(debugging + '/json/list').then(r => r.json());
  const version = await fetch(debugging + '/json/version').then(r => r.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await Promise.race([once(socket, 'open'), pause(10000, undefined, { ref: false }).then(() => {
    throw new Error('Chrome debugging socket did not open');
  })]);
  const page = new Connection(socket);
  await page.send('Page.enable');
  await page.send('Network.enable');
  await page.send('Runtime.enable');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const catalogue = await fetch(origin + '/manifest.json').then(r => r.json());
  const byFile = new Map(catalogue.assets.map(asset => [asset.file, asset.id]));
  await page.send('Page.navigate', { url: origin });
  await page.text('article h1', 'Field archive');

  const chunkRows = () => page.events.filter(event =>
    event.method === 'Network.requestWillBeSent' && event.params.request.url.includes('/chunks/'),
  ).map(({ params }) => ({
    resource: byFile.get(params.request.url.split('/').at(-1)),
    requestId: params.requestId,
    start: params.timestamp,
    initiator: params.initiator.type,
    url: params.request.url,
  }));
  const cold = chunkRows();
  assert.deepEqual(cold.map(row => row.resource), ['cover']);

  await page.click('aside [data-route="/survey"]');
  await page.text('article h1', 'Survey register');
  assert.deepEqual(chunkRows().slice(cold.length).map(row => row.resource).sort(),
    ['survey', 'traverse-math']);
  await page.click('[data-tab="staging"]');
  await page.text('article h1', 'Stage child sheets');
  // Raise the cold byte budget so all three survey children are staged and the
  // overlap assertions below keep observing three parallel child imports.
  await page.evaluate(`(() => {
    const input = document.querySelector('input[name="coldBytes"]');
    input.value = '1048576';
    input.form.requestSubmit();
  })()`);
  await page.text('article', 'Cold budget left');
  await page.click('[data-action="stage"]');
  await page.text('article h2', 'Completed batch 1');
  const staged = chunkRows().filter(row => ['transects', 'levels', 'bearings'].includes(row.resource));
  assert.deepEqual(staged.map(row => row.resource), ['transects', 'levels', 'bearings']);

  await page.click('[data-tab="release"]');
  await page.text('article h1', 'Issue a reading edition');
  await page.click('[data-select="/survey/levels"]');
  await page.click('[data-action="issue"]');
  await page.text('.issues', 'Open /survey/levels in this reading session.');
  const requestCount = chunkRows().length;
  await page.click('aside [data-route="/survey/levels"]');
  await page.text('article h1', 'Level reductions');
  assert.equal(chunkRows().length, requestCount);
  assert.equal(await page.evaluate('location.hash'), '#/survey/levels');

  await page.evaluate('history.back()');
  await page.text('article h1', 'Survey register');
  await page.evaluate('history.forward()');
  await page.text('article h1', 'Level reductions');
  await page.click('[data-tab="release"]');
  await page.text('article h1', 'Issue a reading edition');
  await page.click('[data-action="issue"]');
  await page.text('article', 'Admission passed');
  await page.text('article', 'Download edition manifest');
  const href = await page.evaluate('document.querySelector("a[download]").href');
  const edition = await page.evaluate(`fetch(${JSON.stringify(href)}).then(r=>r.json())`);
  assert.deepEqual(edition.navigation.map(row => row.path), ['/', '/survey/levels']);
  assert.equal(edition.navigation[1].parent, '/');
  assert.deepEqual(edition.assets.map(row => row.id).sort(), ['cover', 'levels', 'traverse-math']);

  await page.evaluate(`[...document.querySelectorAll('article button')].find(b=>b.textContent==='Level reductions' && !b.matches('[data-route]')).click()`);
  await page.text('article h2', 'Level reductions');
  assert.equal(await page.evaluate('!!document.querySelector("aside")'), false);
  assert.equal(await page.evaluate(`!!document.querySelector('article [data-route="/survey"]')`), false);

  const timings = await page.evaluate(`performance.getEntriesByType('resource')
    .filter(row=>row.name.includes('/chunks/')).map(row=>row.toJSON())`);
  const sessionBase = new URL(cold[0].url).pathname.split('/chunks/')[0];
  const receipts = await fetch(origin + sessionBase + '/receipts').then(r => r.json());
  assert.equal(receipts.filter(row => row.id === 'traverse-math').length, 1);
  assert.equal(timings.length, 6);
  assert(timings.every(row => row.decodedBodySize > 0 && row.responseEnd >= row.responseStart));
  assert(receipts.every(row => row.status === 200 && row.finished));
  const serverById = new Map(receipts.map(row => [row.id, row]));
  const transect = serverById.get('transects');
  const levels = serverById.get('levels');
  const bearings = serverById.get('bearings');
  const overlap = Math.min(transect.end, levels.end) - Math.max(transect.start, levels.start);
  assert(overlap > 0);
  assert(bearings.start >= Math.min(transect.end, levels.end));
  assert.equal(page.events.filter(row => row.method === 'Runtime.exceptionThrown').length, 0);

  const cdp = chunkRows().map(row => {
    const received = page.events.find(event => event.method === 'Network.responseReceived' &&
      event.params.requestId === row.requestId);
    const finished = page.events.find(event => event.method === 'Network.loadingFinished' &&
      event.params.requestId === row.requestId);
    assert.equal(received?.params.response.status, 200);
    assert(finished);
    return { ...row, status: received.params.response.status, finish: finished.params.timestamp,
      encoded: finished.params.encodedDataLength };
  });
  const prior = page.events.length;
  await page.send('Page.navigate', { url: origin + '/#/' });
  await page.text('article h1', 'Field archive');
  const deep = new URL(origin);
  deep.searchParams.set('view', 'deep-link');
  deep.hash = '/survey/transects/peg-book';
  await page.send('Page.navigate', { url: deep.href });
  await page.text('article h1', 'Peg plan');
  const deepHash = await page.evaluate('location.hash');
  assert.equal(deepHash, '#/survey/transects/peg-book');
  const deepVisits = await page.evaluate(`performance.getEntriesByType('resource')
    .filter(row=>row.name.includes('/chunks/')).map(row=>row.toJSON())`);
  const deepResources = deepVisits.map(row => byFile.get(row.name.split('/').at(-1))).sort();
  assert.deepEqual(deepResources, ['peg-book', 'station-evidence', 'traverse-math']);
  assert(page.events.slice(prior).some(row => row.method === 'Network.requestWillBeSent' &&
    row.params.request.url.endsWith(catalogue.assets.find(asset => asset.id === 'peg-book').file)));
  const result = {
    recordedAt: new Date().toISOString(), browser: version.Browser, userAgent: version['User-Agent'],
    build: catalogue.build, origin, localDelayMs: 140, requestCount, stageOrder: staged.map(row => row.resource),
    overlapMs: overlap, coldEntries: cold.map(row => row.resource),
    sharedDependencyResponses: 1, newRequestsOnWarmOpen: cdp.length - requestCount,
    deniedBeforeVisit: true, issuedAfterVisit: true, browserExceptions: 0,
    cdp, timings, receipts, edition,
    deepLink: { path: deepHash, modules: deepResources, timings: deepVisits },
  };
  const output = process.env.ROUTELOOM_EVIDENCE ?? resolve(local, 'chromium-evidence.json');
  await writeFile(output, JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify({
    output, browser: result.browser, build: result.build, chunks: cdp.length,
    overlapMs: overlap, warmedOpenRequests: result.newRequestsOnWarmOpen, edition: edition.edition,
  }));
} finally {
  socket?.close();
  if (processHandle.pid && processHandle.exitCode === null) {
    const ended = once(processHandle, 'exit');
    if (process.platform === 'win32') {
      const taskkill = spawn('taskkill.exe', ['/PID', String(processHandle.pid), '/T', '/F'], {
        windowsHide: true, stdio: 'ignore',
      });
      await once(taskkill, 'exit');
    } else {
      processHandle.kill();
    }
    await Promise.race([ended, pause(4000)]);
  }
  await new Promise(resolve => server.close(resolve));
  await rm(profile, { recursive: true, force: true, maxRetries: 7, retryDelay: 200 });
}
