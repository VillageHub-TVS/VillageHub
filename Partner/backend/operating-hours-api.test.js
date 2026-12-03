import assert from 'node:assert/strict';
import test from 'node:test';
import { HOST, cookiePair, fakeRequest, fakeResponse } from './fake-http.js';
import { createOperatingHoursApi, validateDate, validatePayload } from './operating-hours-api.js';
import { MIN_SECRET_LENGTH, createSessionManager } from './session.js';
import { SupabaseError } from './supabase.js';

const WEEK = {
  timezone: 'America/Los_Angeles',
  days: Array.from({ length: 7 }, (_, day) => ({
    day_of_week: day,
    is_open: day >= 1 && day <= 5,
    ranges: day >= 1 && day <= 5 ? [{ opens_at: '09:00', closes_at: '17:00' }] : [],
  })),
};

const OVERRIDE_ROW = {
  override_date: '2026-11-19', is_closed: false, opens_at: '10:00:00', closes_at: '14:00:00',
  location: 'Library', note: null,
};

function defaultRequest(path, { method = 'GET' } = {}) {
  if (method === 'PATCH') return [];
  if (method === 'POST') return [OVERRIDE_ROW];
  if (method === 'DELETE') return null;
  if (path.startsWith('organization_hours_settings')) return [{ timezone: 'America/Denver' }];
  if (path.startsWith('organizations')) return [{ location: ' 100 Example Street ' }];
  if (path.startsWith('organization_date_overrides')) return [OVERRIDE_ROW];
  return [{ day_of_week: 1, opens_at: '09:00:00', closes_at: '17:00:00' }];
}

function setup({ rpc = async () => null, request = defaultRequest } = {}) {
  const calls = [];
  const db = {
    async request(path, options = {}) {
      calls.push({ path, method: options.method ?? 'GET', body: options.body });
      return request(path, options);
    },
    async rpc(name, args) {
      calls.push({ rpc: name, args });
      return rpc(name, args);
    },
  };
  const sessions = createSessionManager({ secret: 'h'.repeat(MIN_SECRET_LENGTH) });
  const api = createOperatingHoursApi({ db, sessions });

  async function send(handler, method, { url, body, organizationId, headers = { origin: `http://${HOST}` } }) {
    const cookie = organizationId ? cookiePair(sessions.issue(organizationId)) : undefined;
    const req = fakeRequest({ method, url, body, headers: { ...headers, ...(cookie && { cookie }) } });
    const res = fakeResponse();
    await handler(req, res, new URL(url, `http://${HOST}`));
    return res;
  }
  const call = (method, { url = '/api/operating-hours', ...options } = {}) =>
    send(api.handle, method, { url, ...options });
  const callOverride = (method, { url = '/api/date-override?date=2026-11-19', ...options } = {}) =>
    send(api.handleDateOverride, method, { url, ...options });
  return { calls, call, callOverride };
}

test('signed-out requests are refused before any database call', async () => {
  const { calls, call } = setup();
  assert.equal((await call('GET')).statusCode, 401);
  assert.equal((await call('PUT', { body: WEEK })).statusCode, 401);
  assert.equal(calls.length, 0);
});

test('GET reads the session organization’s hours and ignores ?org=', async () => {
  const { calls, call } = setup();
  const res = await call('GET', { url: '/api/operating-hours?org=999', organizationId: 7 });
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.configured, true);
  assert.equal(body.timezone, 'America/Denver');
  assert.deepEqual(body.days[1], { day_of_week: 1, is_open: true, ranges: [{ opens_at: '09:00', closes_at: '17:00' }] });
  assert.equal(body.location, '100 Example Street');
  assert.deepEqual(body.overrides, [
    { date: '2026-11-19', is_closed: false, opens_at: '10:00', closes_at: '14:00', location: 'Library', note: null },
  ]);
  assert.equal(calls.length, 4);
  for (const { path } of calls) assert.match(path, /(organization_id|[?&]id)=eq\.7&/);
});

test('GET still returns the hours when the location cannot be read', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { call } = setup({
    request: (path, options) => {
      if (path.startsWith('organizations')) throw new SupabaseError(500, null, 'down');
      return defaultRequest(path, options);
    },
  });
  const res = await call('GET', { organizationId: 7 });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().location, null);
});

test('PUT saves for the session organization only', async () => {
  const { calls, call } = setup();
  const res = await call('PUT', { url: '/api/operating-hours?org=999', body: WEEK, organizationId: 7 });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls, [{ rpc: 'save_weekly_hours', args: { p_org: 7, p_timezone: WEEK.timezone, p_days: WEEK.days } }]);
});

test('PUT from another site is refused', async () => {
  const { calls, call } = setup();
  const res = await call('PUT', { body: WEEK, organizationId: 7, headers: { origin: 'https://evil.example' } });
  assert.equal(res.statusCode, 403);
  assert.equal(calls.length, 0);
});

test('invalid schedules are a 400', async () => {
  const { calls, call } = setup();
  const overlapping = structuredClone(WEEK);
  overlapping.days[1].ranges.push({ opens_at: '16:00', closes_at: '18:00' });
  const res = await call('PUT', { body: overlapping, organizationId: 7 });
  assert.equal(res.statusCode, 400);
  assert.match(res.json().error, /overlap/);
  assert.equal(calls.length, 0);
  assert.throws(() => validatePayload({ ...WEEK, timezone: 'Mars/Olympus' }), /time zone/);
});

test('a session for a deleted organization is treated as signed out', async () => {
  const { call } = setup({ rpc: async () => { throw new SupabaseError(404, 'P0002', 'Organization 7 does not exist.'); } });
  const res = await call('PUT', { body: WEEK, organizationId: 7 });
  assert.equal(res.statusCode, 401);
});

test('only GET and PUT are allowed', async () => {
  const { call } = setup();
  const res = await call('DELETE', { organizationId: 7 });
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'GET, PUT');
});

/* ------------------------------ Date overrides ------------------------------ */

const OPEN_OVERRIDE = { is_closed: false, opens_at: '10:00', closes_at: '14:00', location: ' Library ', note: '' };

test('date overrides refuse signed-out and cross-site requests before any database call', async () => {
  const { calls, callOverride } = setup();
  assert.equal((await callOverride('PUT', { body: OPEN_OVERRIDE })).statusCode, 401);
  assert.equal((await callOverride('DELETE')).statusCode, 401);
  const crossSite = await callOverride('DELETE', { organizationId: 7, headers: { origin: 'https://evil.example' } });
  assert.equal(crossSite.statusCode, 403);
  assert.equal(calls.length, 0);
});

test('PUT adds a date override for the session organization and ignores ?org=', async () => {
  const { calls, callOverride } = setup();
  const res = await callOverride('PUT', {
    url: '/api/date-override?org=999&date=2026-11-19', body: OPEN_OVERRIDE, organizationId: 7,
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json().override, {
    date: '2026-11-19', is_closed: false, opens_at: '10:00', closes_at: '14:00', location: 'Library', note: null,
  });
  const [update, insert] = calls;
  assert.equal(update.method, 'PATCH');
  assert.match(update.path, /organization_id=eq\.7&override_date=eq\.2026-11-19&/);
  assert.equal(insert.method, 'POST');
  assert.deepEqual(insert.body, {
    organization_id: 7, override_date: '2026-11-19',
    is_closed: false, opens_at: '10:00', closes_at: '14:00', location: 'Library', note: null,
  });
});

test('PUT updates an existing date override in place', async () => {
  const { calls, callOverride } = setup({
    request: (path, options) => (options.method === 'PATCH' ? [OVERRIDE_ROW] : defaultRequest(path, options)),
  });
  const res = await callOverride('PUT', { body: { is_closed: true }, organizationId: 7 });
  assert.equal(res.statusCode, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.is_closed, true);
  assert.equal(calls[0].body.opens_at, null);
});

test('DELETE removes only the session organization’s date', async () => {
  const { calls, callOverride } = setup();
  const res = await callOverride('DELETE', { url: '/api/date-override?org=999&date=2026-11-19', organizationId: 7 });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(calls.map(({ method, path }) => [method, path]), [
    ['DELETE', 'organization_date_overrides?organization_id=eq.7&override_date=eq.2026-11-19'],
  ]);
});

test('invalid dates and times are a 400', async () => {
  const { calls, callOverride } = setup();
  const badDate = await callOverride('DELETE', { url: '/api/date-override?date=2026-02-30', organizationId: 7 });
  assert.equal(badDate.statusCode, 400);
  const badTimes = await callOverride('PUT', {
    body: { is_closed: false, opens_at: '14:00', closes_at: '10:00' }, organizationId: 7,
  });
  assert.equal(badTimes.statusCode, 400);
  assert.equal(calls.length, 0);
  assert.throws(() => validateDate('19-11-2026'), /valid date/);
});

test('a date override for a deleted organization is treated as signed out', async () => {
  const { callOverride } = setup({
    request: (path, options) => {
      if (options.method === 'POST') throw new SupabaseError(409, '23503', 'violates foreign key constraint');
      return defaultRequest(path, options);
    },
  });
  const res = await callOverride('PUT', { body: OPEN_OVERRIDE, organizationId: 7 });
  assert.equal(res.statusCode, 401);
});

test('date overrides only allow PUT and DELETE', async () => {
  const { callOverride } = setup();
  const res = await callOverride('GET', { organizationId: 7 });
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.allow, 'PUT, DELETE');
});
