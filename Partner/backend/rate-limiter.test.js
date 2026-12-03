import assert from 'node:assert/strict';
import test from 'node:test';
import { createRateLimiter } from './rate-limiter.js';

function setup(options = {}) {
  let time = 0;
  const limiter = createRateLimiter({ limit: 3, windowMs: 60_000, now: () => time, ...options });
  return { limiter, advance: (ms) => { time += ms; } };
}

test('limits a key after `limit` hits and reports seconds until the window ends', () => {
  const { limiter, advance } = setup();
  limiter.hit('a');
  limiter.hit('a');
  assert.equal(limiter.retryAfterSeconds('a'), 0);
  limiter.hit('a');
  assert.equal(limiter.retryAfterSeconds('a'), 60);
  advance(59_500);
  assert.equal(limiter.retryAfterSeconds('a'), 1);
  assert.equal(limiter.retryAfterSeconds('b'), 0);
});

test('the window resets once it has passed', () => {
  const { limiter, advance } = setup();
  for (let i = 0; i < 3; i += 1) limiter.hit('a');
  advance(60_000);
  assert.equal(limiter.retryAfterSeconds('a'), 0);
  limiter.hit('a');
  assert.equal(limiter.retryAfterSeconds('a'), 0);
});

test('reset() clears a key', () => {
  const { limiter } = setup();
  for (let i = 0; i < 3; i += 1) limiter.hit('a');
  limiter.reset('a');
  assert.equal(limiter.retryAfterSeconds('a'), 0);
});

test('never tracks more than maxKeys, dropping expired then oldest entries', () => {
  const { limiter, advance } = setup({ limit: 1, maxKeys: 2 });
  limiter.hit('old');
  advance(1);
  limiter.hit('newer');
  limiter.hit('newest');
  assert.equal(limiter.retryAfterSeconds('old'), 0);
  assert.ok(limiter.retryAfterSeconds('newer') > 0);
  assert.ok(limiter.retryAfterSeconds('newest') > 0);
});

test('rejects invalid options', () => {
  assert.throws(() => createRateLimiter({ limit: 0, windowMs: 1 }), TypeError);
  assert.throws(() => createRateLimiter({ limit: 1, windowMs: 0 }), TypeError);
});
