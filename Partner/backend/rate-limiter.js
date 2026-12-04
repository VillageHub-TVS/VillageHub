// Partner/backend/rate-limiter.js
// Server-side only. Fixed-window counter kept in memory, so limits reset when
// the server restarts and are not shared between server processes.

export function createRateLimiter({ limit, windowMs, now = () => Date.now(), maxKeys = 10_000 }) {
  if (!Number.isInteger(limit) || limit < 1) throw new TypeError('limit must be a positive integer.');
  if (!Number.isFinite(windowMs) || windowMs <= 0) throw new TypeError('windowMs must be positive.');

  const windows = new Map();

  function current(key) {
    const entry = windows.get(key);
    if (entry && entry.resetAt <= now()) {
      windows.delete(key);
      return undefined;
    }
    return entry;
  }

  function makeRoom() {
    if (windows.size < maxKeys) return;
    const time = now();
    for (const [key, entry] of windows) {
      if (entry.resetAt <= time) windows.delete(key);
    }
    // Still full: drop the oldest window rather than grow without bound.
    if (windows.size >= maxKeys) windows.delete(windows.keys().next().value);
  }

  return {
    // Seconds until `key` may try again, or 0 when it is not limited.
    retryAfterSeconds(key) {
      const entry = current(key);
      return entry && entry.count >= limit ? Math.max(1, Math.ceil((entry.resetAt - now()) / 1000)) : 0;
    },
    hit(key) {
      const entry = current(key);
      if (entry) {
        entry.count += 1;
        return;
      }
      makeRoom();
      windows.set(key, { count: 1, resetAt: now() + windowMs });
    },
    reset(key) {
      windows.delete(key);
    },
  };
}
