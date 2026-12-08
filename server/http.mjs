export function sendBuffer(response, status, payload, extra = {}) {
  response.writeHead(status, {
    'Content-Type': payload.type,
    'Content-Length': payload.length,
    'Cache-Control': 'no-store',
    ...extra,
  });
  response.end(payload.buffer);
}

export function sendJSON(response, status, value, extra = {}) {
  const buffer = Buffer.from(JSON.stringify(value));
  sendBuffer(response, status, {
    type: 'application/json; charset=utf-8',
    length: buffer.byteLength,
    buffer,
  }, extra);
}

export async function readJSON(request) {
  const parts = [];
  let bytes = 0;
  for await (const part of request) {
    bytes += part.length;
    if (bytes > 4 * 1024 * 1024) throw new Error('Edition draft is too large');
    parts.push(part);
  }
  const text = Buffer.concat(parts).toString('utf8');
  return text ? JSON.parse(text) : {};
}

export function allowMethod(request, response, allowed) {
  if (allowed.includes(request.method)) return true;
  sendJSON(response, 405, { error: 'Method unavailable for this resource' }, {
    Allow: allowed.join(', '),
  });
  return false;
}

export function deliverChunk(response, session, chunk, delay) {
  const finish = session.beginDelivery(chunk.asset);
  response.once('finish', () => finish(200, chunk.body.length, true));
  response.once('close', () => {
    if (!response.writableFinished) finish(0, 0, false);
  });
  const deliver = () => {
    if (response.destroyed) return;
    sendBuffer(response, 200, chunk.body, {
      'Cache-Control': 'private, max-age=3600, immutable',
      'Server-Timing': 'archive;desc="local module"',
    });
  };
  if (delay > 0) setTimeout(deliver, delay);
  else deliver();
}
