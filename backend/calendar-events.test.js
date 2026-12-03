const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const calendarEventsRouter = require('./calendar-events');

async function withServer(run) {
  const events = [
    { id: 'early', start_date: '2026-01-01T10:00:00Z' },
    { id: 'late', start_date: '2026-12-01T10:00:00Z' },
  ];
  const users = {
    admin: { id: 'admin', role: 'admin', is_admin: false },
    resident: { id: 'resident', role: 'resident', is_admin: false },
  };
  const supabase = {
    from(table) {
      let id;
      let from;
      let to;
      return {
        select() { return this; },
        eq(_column, value) { id = value; return this; },
        maybeSingle: async () => ({ data: users[id] || null, error: null }),
        gte(_column, value) { from = value; return this; },
        lte(_column, value) { to = value; return this; },
        order() { return this; },
        range: async (start, end) => {
          const filtered = events.filter((event) =>
            (!from || new Date(event.end_date) >= new Date(from)) &&
            (!to || new Date(event.start_date) <= new Date(to))
          );
          return { data: filtered.slice(start, end + 1), count: filtered.length, error: null };
        },
        insert(row) {
          events.push({ id: 'new-event', ...row });
          return {
            select() { return this; },
            single: async () => ({ data: { id: 'new-event' }, error: null }),
          };
        },
      };
    },
  };
  const app = express();
  app.use(express.json());
  app.use('/events', calendarEventsRouter(supabase, async (token) => {
    if (token === 'invalid') throw new Error('Invalid token');
    return { uid: token };
  }, () => 7));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    await run(`http://127.0.0.1:${server.address().port}/events`, events);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
}

test('all events are returned without a one-week window', async () => {
  await withServer(async (url, events) => {
    for (let i = 0; i < 1000; i++) events.push({ id: `event-${i}` });
    const response = await fetch(`${url}?all=true`);
    assert.equal(response.status, 200);
    const result = (await response.json()).events;
    assert.equal(result.length, 1002);
    assert.deepEqual(result.slice(0, 2).map((event) => event.id), ['early', 'late']);
    assert.equal(result[1001].id, 'event-999');
  });
});

test('the default endpoint retains its date window', async () => {
  await withServer(async (url, events) => {
    events[0].end_date = '2026-01-01T11:00:00Z';
    events[1].end_date = '2026-12-01T11:00:00Z';
    const response = await fetch(`${url}?from=2026-12-01T00:00:00Z`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).events.map((event) => event.id), ['late']);
    assert.equal((await fetch(`${url}?from=invalid`)).status, 400);
  });
});

test('only a verified Supabase admin can create an event', async () => {
  await withServer(async (url, events) => {
    const event = {
      title: ' Community event ',
      startDate: '2026-12-10T12:00:00Z',
      endDate: '2026-12-10T12:00:00Z',
      createdBy: 'other-user',
    };
    const create = (token, body = event) => fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(body),
    });
    assert.equal((await create()).status, 401);
    assert.equal((await create('invalid')).status, 401);
    assert.equal((await create('resident')).status, 403);
    assert.equal((await create('unknown')).status, 403);
    assert.equal((await create('admin', { ...event, endDate: '2026-12-09T12:00:00Z' })).status, 400);
    assert.equal(events.length, 2);

    const response = await create('admin');
    assert.equal(response.status, 201);
    assert.equal((await response.json()).id, 'new-event');
    assert.equal(events[2].created_by, 'admin');
    assert.equal(events[2].title, 'Community event');
  });
});

test('database read failures return an error instead of an empty calendar', async () => {
  const app = express();
  app.use('/events', calendarEventsRouter({
    from: () => ({
      select() { return this; },
      order() { return this; },
      range: async () => ({ data: null, error: new Error('database unavailable') }),
    }),
  }, async () => ({}), () => 7));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/events?all=true`);
    assert.equal(response.status, 500);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
});
