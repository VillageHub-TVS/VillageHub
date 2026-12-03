import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { createRequestHandler, routes, scripts } from './app.js';
import { cookiePair, fakeRequest, fakeResponse } from './fake-http.js';
import { createRateLimiter } from './rate-limiter.js';
import { MIN_SECRET_LENGTH, createSessionManager } from './session.js';

const BACKEND_URL = new URL('.', import.meta.url);
const FRONTEND_URL = new URL('../frontend/', import.meta.url);

async function modulesIn(folder) {
  return (await readdir(folder)).filter((file) => file.endsWith('.js') && !file.endsWith('.test.js'));
}

const SERVER_ONLY = await modulesIn(BACKEND_URL);

function setup() {
  const sessions = createSessionManager({ secret: 'a'.repeat(MIN_SECRET_LENGTH) });
  const db = {
    request: async () => { throw new Error('unexpected database call'); },
    rpc: async () => { throw new Error('unexpected database call'); },
  };
  const handle = createRequestHandler({
    db,
    sessions,
    loginLimiter: createRateLimiter({ limit: 5, windowMs: 1000 }),
    signupLimiter: createRateLimiter({ limit: 5, windowMs: 1000 }),
  });
  async function get(url, { signedIn = false, method = 'GET' } = {}) {
    const headers = signedIn ? { cookie: cookiePair(sessions.issue(3)) } : {};
    const res = fakeResponse();
    handle(fakeRequest({ method, url, headers }), res);
    return res.done;
  }
  return { get };
}

test('signed-out visitors to portal pages are sent to log in, keeping where they were going', async () => {
  const { get } = setup();
  for (const [path, route] of Object.entries(routes)) {
    if (route.access !== 'member') continue;
    const res = await get(path);
    assert.equal(res.statusCode, 302, path);
    assert.equal(res.headers.location, `/login?next=${encodeURIComponent(path)}`);
  }
  assert.equal(routes['/set-operating-hours'].access, 'member');
});

test('signed-in partners get portal pages, and the log in page sends them to the overview', async () => {
  const { get } = setup();
  const overview = await get('/overview', { signedIn: true });
  assert.equal(overview.statusCode, 200);
  assert.match(overview.body, /<aside class="sidebar"/);
  assert.match(overview.body, /src="\/overview\.js"/);

  const login = await get('/login', { signedIn: true });
  assert.equal(login.statusCode, 302);
  assert.equal(login.headers.location, '/overview');
});

test('log in, create account, and forgot password render standalone for signed-out visitors', async () => {
  const { get } = setup();
  for (const path of ['/login', '/create-account', '/forgot-password']) {
    const res = await get(path);
    assert.equal(res.statusCode, 200, path);
    assert.doesNotMatch(res.body, /class="sidebar"/);
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(res.headers['x-frame-options'], 'DENY');
  }
  assert.equal((await get('/create-account', { signedIn: true })).statusCode, 200);
});

test('server-only modules are never served, and allowlisted browser modules are', async () => {
  const { get } = setup();
  for (const file of SERVER_ONLY) {
    assert.equal(scripts.has(file), false, file);
    assert.equal((await get(`/${file}`)).statusCode, 404, file);
  }
  const res = await get('/portal-api.js');
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['content-type'], /text\/javascript/);
  assert.equal((await get('/nested/portal-api.js')).statusCode, 404);
});

test('browser modules only import other browser modules', async () => {
  for (const file of scripts) {
    const source = await readFile(new URL(file, FRONTEND_URL), 'utf8');
    for (const [, imported] of source.matchAll(/from\s+'([^']+)'/g)) {
      const name = imported.replace(/^\.\//, '');
      assert.ok(scripts.has(name), `${file} imports ${imported}, which the browser cannot load`);
    }
  }
});

test('every page has its script allowlisted, and the allowlist is exactly the frontend modules', async () => {
  for (const route of Object.values(routes)) assert.ok(scripts.has(`${route.page}.js`), route.page);
  assert.deepEqual([...scripts].sort(), (await modulesIn(FRONTEND_URL)).sort());
  assert.ok(SERVER_ONLY.includes('supabase.js'));
});

test('unknown API paths are JSON 404s and other methods on pages are 405', async () => {
  const { get } = setup();
  const api = await get('/api/nope');
  assert.equal(api.statusCode, 404);
  assert.deepEqual(api.json(), { error: 'Not found.' });
  assert.equal((await get('/overview', { method: 'POST' })).statusCode, 405);
  assert.equal((await get('/')).headers.location, '/overview');
});
