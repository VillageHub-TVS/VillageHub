import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_SECRET_LENGTH, REMEMBER_ME_TTL_SECONDS, SESSION_COOKIE, SESSION_TTL_SECONDS,
  createSessionManager, parseCookies, resolveSessionSecret,
} from './session.js';

const SECRET = 'x'.repeat(MIN_SECRET_LENGTH);
const requestWith = (setCookie) => ({ headers: { cookie: setCookie.split(';')[0] } });

function clock(start = Date.UTC(2026, 0, 1)) {
  let time = start;
  return { now: () => time, advance: (seconds) => { time += seconds * 1000; } };
}

test('issued cookies are HttpOnly, SameSite=Lax, and read back as the organization', () => {
  const sessions = createSessionManager({ secret: SECRET });
  const cookie = sessions.issue(42);
  assert.match(cookie, new RegExp(`^${SESSION_COOKIE}=v1\\.`));
  assert.match(cookie, /; Path=\//);
  assert.match(cookie, /; HttpOnly/);
  assert.match(cookie, /; SameSite=Lax/);
  assert.doesNotMatch(cookie, /Secure/);
  assert.equal(sessions.read(requestWith(cookie)).organizationId, 42);
});

test('remember me sets a 30 day Max-Age; otherwise the cookie ends with the browser session', () => {
  const sessions = createSessionManager({ secret: SECRET });
  assert.match(sessions.issue(1, { remember: true }), new RegExp(`Max-Age=${REMEMBER_ME_TTL_SECONDS}`));
  assert.doesNotMatch(sessions.issue(1), /Max-Age/);
});

test('tokens expire after their lifetime even if the browser keeps the cookie', () => {
  const time = clock();
  const sessions = createSessionManager({ secret: SECRET, now: time.now });
  const short = sessions.issue(7);
  const remembered = sessions.issue(7, { remember: true });

  time.advance(SESSION_TTL_SECONDS - 1);
  assert.ok(sessions.read(requestWith(short)));
  time.advance(1);
  assert.equal(sessions.read(requestWith(short)), null);
  assert.ok(sessions.read(requestWith(remembered)));

  time.advance(REMEMBER_ME_TTL_SECONDS);
  assert.equal(sessions.read(requestWith(remembered)), null);
});

test('tampered, foreign, and malformed tokens are rejected', () => {
  const sessions = createSessionManager({ secret: SECRET });
  const other = createSessionManager({ secret: 'y'.repeat(MIN_SECRET_LENGTH) });
  const [, token] = sessions.issue(5).split(';')[0].split('=');
  const [version, payload, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 6, iat: 0, exp: 9_999_999_999 })).toString('base64url');
  const read = (value) => sessions.read({ headers: { cookie: `${SESSION_COOKIE}=${value}` } });

  assert.equal(read(`${version}.${forged}.${signature}`), null);
  assert.equal(read(`v2.${payload}.${signature}`), null);
  assert.equal(read(`${token}.extra`), null);
  assert.equal(read(`${version}.${payload}`), null);
  assert.equal(read('garbage'), null);
  assert.equal(sessions.read(requestWith(other.issue(5))), null);
  assert.equal(sessions.read({ headers: {} }), null);
});

test('clear() expires the cookie with the same attributes', () => {
  const cookie = createSessionManager({ secret: SECRET, secure: true }).clear();
  assert.match(cookie, new RegExp(`^${SESSION_COOKIE}=; `));
  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
});

test('issue() only accepts positive integer organization ids', () => {
  const sessions = createSessionManager({ secret: SECRET });
  for (const id of [0, -1, 1.5, '3', null]) assert.throws(() => sessions.issue(id), TypeError);
});

test('session secrets must be long enough, and required in production', () => {
  assert.throws(() => createSessionManager({ secret: 'short' }));
  assert.throws(() => resolveSessionSecret({ SESSION_SECRET: 'short' }));
  assert.throws(() => resolveSessionSecret({ NODE_ENV: 'production' }), /must be set in production/);
  assert.equal(resolveSessionSecret({ SESSION_SECRET: SECRET }), SECRET);

  const warnings = [];
  const generated = resolveSessionSecret({}, (message) => warnings.push(message));
  assert.ok(generated.length >= MIN_SECRET_LENGTH);
  assert.equal(warnings.length, 1);
});

test('parseCookies keeps the first value of each name and ignores junk', () => {
  assert.deepEqual(parseCookies('a=1; b=2; a=3; junk; =x'), { a: '1', b: '2' });
  assert.deepEqual(parseCookies(undefined), {});
});
