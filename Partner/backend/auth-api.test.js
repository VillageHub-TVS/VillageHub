import assert from 'node:assert/strict';
import test from 'node:test';
import { clientAddress, createAuthApi } from './auth-api.js';
import { HOST, cookiePair, fakeRequest, fakeResponse } from './fake-http.js';
import { createRateLimiter } from './rate-limiter.js';
import { MIN_SECRET_LENGTH, REMEMBER_ME_TTL_SECONDS, createSessionManager } from './session.js';
import { SupabaseError } from './supabase.js';

const ORGANIZATION = {
  id: 12, name: 'Community Support Network', email: 'helloparty@gmail.com',
  phone_number: '+12345678910', category: 'Health', location: '1 Main St',
};
const SIGNUP = {
  name: 'Community Support Network', category: 'Health', location: '1 Main St',
  phone_number: '+12345678910', email: ' HelloParty@Gmail.com ', password: 'password1',
};
const SAME_ORIGIN = { origin: `http://${HOST}` };

// A Supabase stand-in: `rpc` answers come from `rpcs`, table reads return ORGANIZATION
// for its id, and every call is recorded.
function fakeDb({ rpcs = {}, organizations = [ORGANIZATION] } = {}) {
  const calls = [];
  return {
    calls,
    async rpc(name, args) {
      calls.push({ rpc: name, args });
      const answer = rpcs[name];
      return typeof answer === 'function' ? answer(args) : answer;
    },
    async request(path, options = {}) {
      calls.push({ path, ...options });
      const id = Number(/id=eq\.(\d+)/.exec(path)?.[1]);
      const match = organizations.filter((organization) => organization.id === id);
      return options.method === 'PATCH' ? match.map((organization) => ({ ...organization, ...options.body })) : match;
    },
  };
}

function setup(dbOptions) {
  const db = fakeDb(dbOptions);
  const sessions = createSessionManager({ secret: 's'.repeat(MIN_SECRET_LENGTH) });
  const loginLimiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
  const signupLimiter = createRateLimiter({ limit: 3, windowMs: 60_000 });
  const authApi = createAuthApi({ db, sessions, loginLimiter, signupLimiter });

  async function call(method, path, { body, headers = SAME_ORIGIN, cookie, remoteAddress } = {}) {
    const req = fakeRequest({ method, url: path, body, remoteAddress, headers: { ...headers, ...(cookie && { cookie }) } });
    const res = fakeResponse();
    await authApi.handle(req, res, path);
    return res;
  }
  const signedInCookie = (id = ORGANIZATION.id) => cookiePair(sessions.issue(id));
  return { db, sessions, call, signedInCookie, authApi };
}

test('login sends the normalized email as the username and sets a session cookie', async () => {
  const { db, sessions, call } = setup({ rpcs: { verify_organization_login: 12 } });
  const res = await call('POST', '/api/auth/login', {
    body: { email: '  HelloParty@Gmail.com ', password: 'password1', remember: false },
  });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { organization: ORGANIZATION });
  assert.deepEqual(db.calls[0], {
    rpc: 'verify_organization_login', args: { p_username: 'helloparty@gmail.com', p_password: 'password1' },
  });
  const cookie = res.headers['set-cookie'];
  assert.doesNotMatch(cookie, /Max-Age/);
  assert.equal(sessions.read({ headers: { cookie: cookiePair(cookie) } }).organizationId, 12);
});

test('remember me makes the login cookie persistent', async () => {
  const { call } = setup({ rpcs: { verify_organization_login: 12 } });
  const res = await call('POST', '/api/auth/login', {
    body: { email: 'helloparty@gmail.com', password: 'password1', remember: true },
  });
  assert.match(res.headers['set-cookie'], new RegExp(`Max-Age=${REMEMBER_ME_TTL_SECONDS}`));
});

test('wrong password and unknown email get the same generic answer and no cookie', async () => {
  const { call } = setup({ rpcs: { verify_organization_login: null } });
  const wrong = await call('POST', '/api/auth/login', { body: { email: 'helloparty@gmail.com', password: 'nope1234' } });
  const unknown = await call('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'nope1234' } });
  for (const res of [wrong, unknown]) {
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.json(), { error: 'Incorrect email or password.' });
    assert.equal(res.headers['set-cookie'], undefined);
  }
});

test('login requires both fields', async () => {
  const { db, call } = setup();
  const res = await call('POST', '/api/auth/login', { body: { email: 'a@b.co' } });
  assert.equal(res.statusCode, 400);
  assert.equal(db.calls.length, 0);
});

test('repeated failed logins are rate limited per email and per address', async () => {
  const { db, call } = setup({ rpcs: { verify_organization_login: null } });
  const attempt = (email, remoteAddress) =>
    call('POST', '/api/auth/login', { body: { email, password: 'wrong-pass1' }, remoteAddress });

  for (let i = 0; i < 3; i += 1) assert.equal((await attempt('a@b.co', `198.51.100.${i}`)).statusCode, 401);
  const limited = await attempt('A@B.co', '198.51.100.99');
  assert.equal(limited.statusCode, 429);
  assert.ok(Number(limited.headers['retry-after']) > 0);
  assert.equal(db.calls.length, 3);

  for (let i = 0; i < 3; i += 1) await attempt(`user${i}@b.co`, '192.0.2.1');
  assert.equal((await attempt('fresh@b.co', '192.0.2.1')).statusCode, 429);
});

test('a successful login clears that email’s failure count', async () => {
  let answer = null;
  const { call } = setup({ rpcs: { verify_organization_login: () => answer } });
  const attempt = () => call('POST', '/api/auth/login', {
    body: { email: 'helloparty@gmail.com', password: 'password1' }, remoteAddress: `198.51.100.${Math.random()}`,
  });
  await attempt();
  await attempt();
  answer = 12;
  assert.equal((await attempt()).statusCode, 200);
  answer = null;
  await attempt();
  await attempt();
  assert.equal((await attempt()).statusCode, 401);
});

test('state-changing requests from another site are refused', async () => {
  const { db, call } = setup({ rpcs: { verify_organization_login: 12 } });
  const body = { email: 'helloparty@gmail.com', password: 'password1' };
  assert.equal((await call('POST', '/api/auth/login', { body, headers: { origin: 'https://evil.example' } })).statusCode, 403);
  assert.equal((await call('POST', '/api/auth/login', { body, headers: { 'sec-fetch-site': 'cross-site' } })).statusCode, 403);
  assert.equal((await call('POST', '/api/auth/login', { body, headers: { origin: 'null' } })).statusCode, 403);
  assert.equal(db.calls.length, 0);
});

test('JSON bodies must be sent as application/json', async () => {
  const { call } = setup();
  const res = await call('POST', '/api/auth/login', {
    body: 'email=a@b.co', headers: { ...SAME_ORIGIN, 'content-type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(res.statusCode, 415);
});

test('signup creates the account with the email as username and signs the partner in', async () => {
  const { db, sessions, call } = setup({ rpcs: { create_organization_account: 12 } });
  const res = await call('POST', '/api/auth/signup', { body: SIGNUP });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.json(), { organization: ORGANIZATION });
  assert.deepEqual(db.calls[0], {
    rpc: 'create_organization_account',
    args: {
      p_email: 'helloparty@gmail.com', p_password: 'password1', p_name: 'Community Support Network',
      p_phone_number: '+12345678910', p_category: 'Health', p_location: '1 Main St',
    },
  });
  assert.equal(sessions.read({ headers: { cookie: cookiePair(res.headers['set-cookie']) } }).organizationId, 12);
});

test('signup rejects invalid details field by field without touching the database', async () => {
  const { db, call } = setup();
  const res = await call('POST', '/api/auth/signup', { body: { ...SIGNUP, password: 'password', category: 'Other thing' } });
  assert.equal(res.statusCode, 400);
  assert.deepEqual(Object.keys(res.json().fields).sort(), ['category', 'password']);
  assert.equal(db.calls.length, 0);
});

test('signup with an email that is already registered is a 409 on the email field', async () => {
  const { call } = setup({
    rpcs: { create_organization_account: () => { throw new SupabaseError(409, '23505', 'duplicate key'); } },
  });
  const res = await call('POST', '/api/auth/signup', { body: SIGNUP });
  assert.equal(res.statusCode, 409);
  assert.equal(res.json().fields.email, 'An account with this email already exists.');
});

test('database rule violations surface as 400 and unknown database errors as a generic 502', async () => {
  const rejected = setup({
    rpcs: { create_organization_account: () => { throw new SupabaseError(400, '22023', 'Password must be at least 8 characters and include a number.'); } },
  });
  const res = await rejected.call('POST', '/api/auth/signup', { body: SIGNUP });
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /include a number/);

  const failing = setup({
    rpcs: { create_organization_account: () => { throw new SupabaseError(500, 'XX000', 'internal detail'); } },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    const broken = await failing.call('POST', '/api/auth/signup', { body: SIGNUP });
    assert.equal(broken.statusCode, 502);
    assert.doesNotMatch(broken.body, /internal detail/);
  } finally {
    console.error = originalError;
  }
});

test('signup is refused while signed in', async () => {
  const { db, call, signedInCookie } = setup();
  const res = await call('POST', '/api/auth/signup', { body: SIGNUP, cookie: signedInCookie() });
  assert.equal(res.statusCode, 409);
  assert.equal(db.calls.some((c) => c.rpc), false);
});

test('session returns the signed-in organization, and clears stale cookies', async () => {
  const { call, signedInCookie } = setup();
  const signedIn = await call('GET', '/api/auth/session', { cookie: signedInCookie() });
  assert.equal(signedIn.statusCode, 200);
  assert.deepEqual(signedIn.json(), { organization: ORGANIZATION });

  const deleted = await call('GET', '/api/auth/session', { cookie: signedInCookie(999) });
  assert.equal(deleted.statusCode, 401);
  assert.match(deleted.headers['set-cookie'], /Max-Age=0/);

  assert.equal((await call('GET', '/api/auth/session')).statusCode, 401);
});

test('logout clears the session cookie', async () => {
  const { call, signedInCookie } = setup();
  const res = await call('POST', '/api/auth/logout', { cookie: signedInCookie() });
  assert.equal(res.statusCode, 204);
  assert.match(res.headers['set-cookie'], /Max-Age=0/);
});

test('updating the organization needs a session and never changes the password', async () => {
  const { db, call, signedInCookie } = setup();
  assert.equal((await call('PATCH', '/api/organization', { body: SIGNUP })).statusCode, 401);

  const res = await call('PATCH', '/api/organization', {
    body: { ...SIGNUP, name: 'Renamed', password: 'new-password1' }, cookie: signedInCookie(),
  });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().organization.name, 'Renamed');
  const patch = db.calls.find((c) => c.method === 'PATCH');
  assert.match(patch.path, /^organizations\?id=eq\.12&/);
  assert.equal('password' in patch.body, false);
  assert.equal(patch.body.email, 'helloparty@gmail.com');
  assert.equal(db.calls.some((c) => c.rpc), false);
});

test('unsupported methods get 405 with an Allow header', async () => {
  const { call } = setup();
  const res = await call('GET', '/api/auth/login');
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'POST');
});

test('clientAddress only trusts X-Forwarded-For when told to', () => {
  const req = fakeRequest({ headers: { 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, remoteAddress: '10.0.0.1' });
  assert.equal(clientAddress(req), '10.0.0.1');
  assert.equal(clientAddress(req, true), '2.2.2.2');
  assert.equal(clientAddress(fakeRequest({ remoteAddress: '10.0.0.1' }), true), '10.0.0.1');
});
