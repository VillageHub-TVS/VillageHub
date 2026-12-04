import http from 'node:http';
import { createRequestHandler } from './app.js';
import { createRateLimiter } from './rate-limiter.js';
import { createSessionManager, resolveSessionSecret } from './session.js';
import { createSupabaseClient } from './supabase.js';

const MINUTE_MS = 60 * 1000;
const port = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const handleRequest = createRequestHandler({
  db: createSupabaseClient({
    url: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  }),
  sessions: createSessionManager({
    secret: resolveSessionSecret(process.env),
    secure: isProduction,
  }),
  loginLimiter: createRateLimiter({ limit: 10, windowMs: 15 * MINUTE_MS }),
  signupLimiter: createRateLimiter({ limit: 10, windowMs: 60 * MINUTE_MS }),
  trustProxy: process.env.TRUST_PROXY === 'true',
});

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.warn('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set. Logins and saving will fail until they are.');
}

http.createServer(handleRequest).listen(port, () => {
  console.log(`Partner portal running at http://localhost:${port}`);
});
