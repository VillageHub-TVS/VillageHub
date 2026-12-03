// Partner/backend/http.js
// Server-side only. Small HTTP helpers shared by the API modules.

export const MAX_BODY_BYTES = 64 * 1024;

export class HttpError extends Error {
  constructor(status, message, { headers = {}, fields } = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
    this.fields = fields;
  }
}

export function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(body));
}

export function sendNoContent(res, headers = {}) {
  res.writeHead(204, { 'Cache-Control': 'no-store', ...headers });
  res.end();
}

export async function readJson(req, maxBytes = MAX_BODY_BYTES) {
  const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415, 'Send the request body as JSON.');

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

// Session cookies are SameSite=Lax; this also refuses state-changing requests
// that a browser marks as coming from another site.
export function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (origin) {
    let host;
    try {
      host = new URL(origin).host;
    } catch {
      host = null;
    }
    if (host !== req.headers.host) throw new HttpError(403, 'Cross-site requests are not allowed.');
    return;
  }
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new HttpError(403, 'Cross-site requests are not allowed.');
  }
}

export function allowMethods(req, methods) {
  if (!methods.includes(req.method)) {
    throw new HttpError(405, 'Method not allowed.', { headers: { Allow: methods.join(', ') } });
  }
}

export function sendApiError(res, error, context) {
  if (error instanceof HttpError) {
    if (error.status >= 500) console.error(`${context}:`, error.message, error.detail ?? '');
    const body = error.fields ? { error: error.message, fields: error.fields } : { error: error.message };
    sendJson(res, error.status, body, error.headers);
    return;
  }
  console.error(`${context}:`, error);
  sendJson(res, 500, { error: 'Something went wrong.' });
}
