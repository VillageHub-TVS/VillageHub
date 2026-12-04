// Partner/frontend/portal-api.js
// Browser helpers for calling the portal's JSON API with the session cookie.

export const LOGIN_PAGE = '/login';
export const HOME_PAGE = '/overview';

export class ApiError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields ?? {};
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Couldn’t reach the server. Check your connection and try again.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.error || 'Something went wrong. Please try again.', data?.fields);
  }
  return data;
}

// The signed-in organization, or null when signed out.
export async function loadSession() {
  try {
    return (await api('/api/auth/session')).organization;
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function logout() {
  return api('/api/auth/logout', { method: 'POST' });
}

// Only same-site page paths are followed after logging in.
export function safeNextPath(value) {
  return typeof value === 'string' && /^\/[a-z0-9-]+$/.test(value) && value !== LOGIN_PAGE ? value : HOME_PAGE;
}

export function loginPath(nextPath = window.location.pathname) {
  return `${LOGIN_PAGE}?next=${encodeURIComponent(nextPath)}`;
}
