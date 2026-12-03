// Partner/backend/session.js
// Server-side only. Signed, HttpOnly session cookies for partner organizations.
//
// The cookie holds `v1.<payload>.<signature>`, where the payload is base64url
// JSON { sub: organization id, iat, exp } and the signature is an HMAC-SHA256
// of `v1.<payload>` with SESSION_SECRET. Sessions are stateless: logging out
// clears the cookie, and changing SESSION_SECRET signs everyone out.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'partner_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;
export const REMEMBER_ME_TTL_SECONDS = 30 * 24 * 60 * 60;
export const MIN_SECRET_LENGTH = 32;
const TOKEN_VERSION = 'v1';

export function resolveSessionSecret(env, warn = console.warn) {
  const secret = env.SESSION_SECRET;
  if (secret) {
    if (secret.length < MIN_SECRET_LENGTH) {
      throw new Error(`SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
    }
    return secret;
  }
  if (env.NODE_ENV === 'production') throw new Error('SESSION_SECRET must be set in production.');
  warn('SESSION_SECRET is not set. Using a random secret, so partners are signed out whenever the server restarts.');
  return randomBytes(32).toString('base64url');
}

export function parseCookies(header) {
  const cookies = {};
  if (typeof header !== 'string') return cookies;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (name && !(name in cookies)) cookies[name] = part.slice(index + 1).trim();
  }
  return cookies;
}

export function createSessionManager({ secret, secure = false, now = () => Date.now() }) {
  if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`Session secret must be at least ${MIN_SECRET_LENGTH} characters.`);
  }

  const sign = (data) => createHmac('sha256', secret).update(data).digest();

  function serializeCookie(value, maxAgeSeconds) {
    const parts = [`${SESSION_COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
    if (maxAgeSeconds !== undefined) parts.push(`Max-Age=${maxAgeSeconds}`);
    if (secure) parts.push('Secure');
    return parts.join('; ');
  }

  function verify(token) {
    const [version, payload, signature, extra] = token.split('.');
    if (version !== TOKEN_VERSION || !payload || !signature || extra !== undefined) return null;

    const expected = sign(`${version}.${payload}`);
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    let claims;
    try {
      claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
    const nowSeconds = Math.floor(now() / 1000);
    if (!Number.isSafeInteger(claims?.sub) || claims.sub <= 0) return null;
    if (!Number.isSafeInteger(claims.exp) || claims.exp <= nowSeconds) return null;
    return { organizationId: claims.sub, expiresAt: claims.exp };
  }

  return {
    // Returns the Set-Cookie value. Without "remember me" the cookie ends with
    // the browser session, and the token itself still expires after 12 hours.
    issue(organizationId, { remember = false } = {}) {
      if (!Number.isSafeInteger(organizationId) || organizationId <= 0) {
        throw new TypeError('organizationId must be a positive integer.');
      }
      const issuedAt = Math.floor(now() / 1000);
      const ttl = remember ? REMEMBER_ME_TTL_SECONDS : SESSION_TTL_SECONDS;
      const payload = Buffer.from(
        JSON.stringify({ sub: organizationId, iat: issuedAt, exp: issuedAt + ttl })
      ).toString('base64url');
      const body = `${TOKEN_VERSION}.${payload}`;
      const token = `${body}.${sign(body).toString('base64url')}`;
      return serializeCookie(token, remember ? ttl : undefined);
    },

    read(req) {
      const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      return token ? verify(token) : null;
    },

    clear() {
      return serializeCookie('', 0);
    },
  };
}
