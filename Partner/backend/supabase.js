// Partner/backend/supabase.js
// Server-side only. Never add this file to the `scripts` allowlist in app.js:
// it runs with the Supabase service role key.

import { HttpError } from './http.js';

// Thrown for any non-2xx answer from Supabase. Callers can map known Postgres
// codes (for example 23505, unique violation) to a friendlier response;
// anything left unmapped surfaces as a generic 502.
export class SupabaseError extends HttpError {
  constructor(upstreamStatus, code, detail) {
    super(502, 'The database request failed.');
    this.upstreamStatus = upstreamStatus;
    this.code = code;
    this.detail = detail;
  }
}

export function createSupabaseClient({ url, serviceKey, fetchImpl = globalThis.fetch }) {
  const baseUrl = url?.replace(/\/$/, '');

  async function request(path, { method = 'GET', body, prefer } = {}) {
    if (!baseUrl || !serviceKey) {
      throw new HttpError(500, 'The server is not configured for the database yet.');
    }
    const headers = {
      apikey: serviceKey,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    // Older service_role keys are JWTs (start with "eyJ") and go in Authorization too.
    // Newer "sb_secret_..." keys are not JWTs and must only be sent in the apikey header.
    if (serviceKey.startsWith('eyJ')) headers.Authorization = `Bearer ${serviceKey}`;
    if (prefer) headers.Prefer = prefer;

    const response = await fetchImpl(`${baseUrl}/rest/v1/${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (!response.ok) {
      let parsed = {};
      try {
        parsed = JSON.parse(text);
      } catch {
        // PostgREST errors are JSON; a proxy error page may not be.
      }
      throw new SupabaseError(response.status, parsed.code ?? null, parsed.message ?? text);
    }
    return text ? JSON.parse(text) : null;
  }

  return {
    request,
    rpc: (name, args) => request(`rpc/${name}`, { method: 'POST', body: args }),
  };
}
