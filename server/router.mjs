import { createServer } from 'node:http';
import { BuiltArchive } from './assets.mjs';
import { SessionLibrary } from './sessions.mjs';
import { sendJSON, readJSON, allowMethod, sendBuffer, deliverChunk } from './http.mjs';
import { examineEdition } from '../release/admission.mjs';

function missing(response, message) {
  sendJSON(response, 404, { error: message });
}

function serveEdition(request, response, session, parts) {
  if (!allowMethod(request, response, ['GET'])) return;
  if (parts.length === 3) {
    sendJSON(response, 200, session.shelf.list());
    return;
  }
  if (parts.length !== 4 || !session.shelf.editions.has(parts[3])) {
    missing(response, 'Edition unavailable in this session');
    return;
  }
  sendJSON(response, 200, session.shelf.get(parts[3]));
}

export async function createDeskServer({ directory, delay = 0 }) {
  const archive = await BuiltArchive.open(directory);
  const sessions = new SessionLibrary(archive.manifest);
  const server = createServer(async (request, response) => {
    try {
      const origin = 'http://127.0.0.1:' + server.address().port;
      const url = new URL(request.url, origin);
      if (url.pathname === '/runs' && request.method === 'POST') {
        const session = sessions.create();
        sendJSON(response, 201, {
          session: session.id,
          build: archive.manifest.build,
          base: '/runs/' + session.id + '/chunks/',
        });
        return;
      }
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] !== 'runs') {
        if (!allowMethod(request, response, ['GET'])) return;
        const resource = archive.staticResource(url.pathname);
        if (!resource) missing(response, 'Unknown archive resource');
        else sendBuffer(response, 200, resource);
        return;
      }
      const session = sessions.find(parts[1]);
      if (!session) {
        missing(response, 'Reading session has ended');
        return;
      }
      const action = parts[2];
      if (action === 'chunks' && parts.length === 4) {
        if (!allowMethod(request, response, ['GET'])) return;
        const chunk = archive.chunk(parts[3]);
        if (!chunk) missing(response, 'Module outside this build');
        else deliverChunk(response, session, chunk, delay);
        return;
      }
      if (action === 'editions') {
        serveEdition(request, response, session, parts);
        return;
      }
      if (action === 'receipts' && parts.length === 3) {
        if (allowMethod(request, response, ['GET'])) sendJSON(response, 200, session.records());
        return;
      }
      if (parts.length === 3 && ['review', 'issue'].includes(action)) {
        if (!allowMethod(request, response, ['POST'])) return;
        const body = await readJSON(request);
        const { draft, materials } = session.readSubmission(body, origin);
        if (action === 'review') {
          sendJSON(response, 200, examineEdition(archive.manifest, draft, materials));
        } else {
          const result = session.shelf.issue(draft, materials);
          sendJSON(response, result.edition ? 201 : 409, result);
        }
        return;
      }
      missing(response, 'Unknown reading operation');
    } catch (error) {
      if (!response.headersSent && !response.destroyed) {
        sendJSON(response, 400, { error: error.message });
      }
    }
  });
  return server;
}
