// Partner/backend/fake-http.js
// Test-only stand-ins for node:http requests and responses. Not served to browsers.

import { Readable } from 'node:stream';

export const HOST = 'portal.test';

export function fakeRequest({ method = 'GET', url = '/', headers = {}, body, remoteAddress = '203.0.113.7' } = {}) {
  const payload = body === undefined ? [] : [Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))];
  const req = Readable.from(payload);
  req.method = method;
  req.url = url;
  req.socket = { remoteAddress };
  req.headers = {
    host: HOST,
    ...(body !== undefined && { 'content-type': 'application/json' }),
    ...Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value])),
  };
  return req;
}

export function fakeResponse() {
  let finish;
  const res = {
    statusCode: 200,
    headers: {},
    body: '',
    done: new Promise((resolve) => { finish = resolve; }),
    setHeader(name, value) {
      res.headers[name.toLowerCase()] = value;
    },
    writeHead(status, headers = {}) {
      res.statusCode = status;
      for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
      return res;
    },
    end(chunk) {
      if (chunk !== undefined) res.body += chunk.toString();
      finish(res);
    },
    json() {
      return JSON.parse(res.body);
    },
  };
  return res;
}

// Returns the `name=value` pair of a Set-Cookie header, for sending back as a Cookie header.
export function cookiePair(setCookie) {
  return setCookie.split(';')[0];
}
