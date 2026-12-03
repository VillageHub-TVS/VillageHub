// Small Supabase client built on fetch (no npm packages needed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// ---------- .env ----------
// admin2/.env first; email-automation/.env can also hold that folder's keys.
for (const file of [path.join(root, '.env'), path.join(root, 'email-automation', '.env')]) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]]) continue; // already set: keep it
    // Strip surrounding quotes, including curly ones pasted from Word, Docs or chat apps.
    const value = m[2]
      .trim()
      .replace(/^[\u201C\u201D\u2018\u2019"']+|[\u201C\u201D\u2018\u2019"']+$/g, '')
      .trim();
    if (value) process.env[m[1]] = value;
  }
}

const env = (...names) => names.map((n) => process.env[n]?.trim()).find(Boolean) ?? '';

// Keep only https://xxxx.supabase.co, even if a path like /rest/v1/ was pasted after it.
function projectUrl(raw) {
  if (!raw) return '';
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

export const config = {
  url: projectUrl(env('SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_URL')),
  anonKey: env('SUPABASE_ANON_KEY', 'EXPO_PUBLIC_SUPABASE_ANON_KEY'),
  serviceKey: env('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY', 'SUPABASE_SERVICE_KEY', 'SUPABASE_KEY'),
};

export function missingConfig() {
  const missing = [];
  if (!config.url) missing.push('SUPABASE_URL');
  else if (/supabase\.com$/i.test(new URL(config.url).hostname)) {
    missing.push('SUPABASE_URL (it should look like https://xxxx.supabase.co, not a supabase.com dashboard link)');
  }
  if (!config.anonKey) missing.push('SUPABASE_ANON_KEY');
  if (!config.serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return missing;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function call(pathname, { method = 'GET', body, key = 'service', token, headers = {} } = {}) {
  const apikey = key === 'anon' ? config.anonKey : config.serviceKey;
  let res;
  try {
    res = await fetch(`${config.url}${pathname}`, {
      method,
      headers: {
        apikey,
        Authorization: `Bearer ${token ?? apikey}`,
        'Content-Type': 'application/json',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new HttpError(502, `Can't reach Supabase at ${config.url}: ${e.cause?.code ?? e.message}`);
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const message = data?.msg ?? data?.message ?? data?.error_description ?? data?.error ?? text ?? res.statusText;
    const code = data?.code ?? data?.error_code;
    // Problems with the server's own setup shouldn't look like "you're signed out" to the browser.
    if (code === '42501') {
      throw new HttpError(500, `Supabase: ${message}. Run the "grant" lines at the end of admin2/supabase/schema.sql in the SQL Editor.`);
    }
    if (pathname.startsWith('/rest/') && (res.status === 401 || res.status === 403)) {
      throw new HttpError(500, `Supabase rejected the service-role key (${message}). Check SUPABASE_SERVICE_ROLE_KEY in admin2/.env.`);
    }
    if (code === '42P01' || code === 'PGRST205') {
      throw new HttpError(500, `A table is missing in Supabase (${message}). Run admin2/supabase/schema.sql in the SQL Editor.`);
    }
    const err = new HttpError(res.status, String(message));
    err.code = data?.code ?? data?.error_code;
    throw err;
  }
  return data;
}

// ---------- Database (PostgREST) ----------
const OPTIONAL_COLUMNS = new Set(['added_by', 'name', 'started_by', 'started_by_email', 'uploaded', 'websites_count']);
const q = (params) => new URLSearchParams(params).toString();

export const db = {
  select: (table, params = {}) => call(`/rest/v1/${table}?${q({ select: '*', ...params })}`),
  // Optional bookkeeping columns (like added_by) are dropped if an older table doesn't have them.
  async insert(table, row) {
    row = { ...row };
    for (;;) {
      try {
        const r = await call(`/rest/v1/${table}`, { method: 'POST', body: row, headers: { Prefer: 'return=representation' } });
        return r[0];
      } catch (e) {
        const col = e.code === 'PGRST204' && e.message.match(/'([^']+)' column/)?.[1];
        if (!col || !OPTIONAL_COLUMNS.has(col) || !(col in row)) throw e;
        console.warn(`Table "${table}" has no "${col}" column; saving without it. Run admin2/supabase/schema.sql to add it.`);
        delete row[col];
      }
    }
  },
  update: (table, params, patch) =>
    call(`/rest/v1/${table}?${q(params)}`, { method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' } }),
  remove: (table, params) =>
    call(`/rest/v1/${table}?${q(params)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } }),
};

// ---------- Auth (GoTrue) ----------
export const auth = {
  signIn: (email, password) =>
    call('/auth/v1/token?grant_type=password', { method: 'POST', key: 'anon', body: { email, password } }),
  refresh: (refreshToken) =>
    call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', key: 'anon', body: { refresh_token: refreshToken } }),
  getUser: (accessToken) => call('/auth/v1/user', { key: 'anon', token: accessToken }),
  signOut: (accessToken) => call('/auth/v1/logout', { method: 'POST', key: 'anon', token: accessToken }).catch(() => {}),

  async findUserByEmail(email) {
    const target = email.trim().toLowerCase();
    for (let page = 1; page <= 50; page++) {
      const data = await call(`/auth/v1/admin/users?page=${page}&per_page=200`);
      const users = data?.users ?? [];
      const hit = users.find((u) => u.email?.toLowerCase() === target);
      if (hit) return hit;
      if (users.length < 200) return null;
    }
    return null;
  },
  createUser: (email, password) =>
    call('/auth/v1/admin/users', { method: 'POST', body: { email, password, email_confirm: true } }),
  setPassword: (userId, password) =>
    call(`/auth/v1/admin/users/${encodeURIComponent(userId)}`, { method: 'PUT', body: { password } }),
};

// ---------- Admin access ----------
export async function getAdmin(userId) {
  const rows = await db.select('admin_users', { user_id: `eq.${userId}`, active: 'is.true', limit: '1' });
  return rows[0] ?? null;
}

// Give someone admin access, creating their login first if a password is given.
export async function grantAdmin({ email, password, addedBy = null }) {
  email = String(email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  if (password && password.length < 8) throw new HttpError(400, 'The password must be at least 8 characters.');

  let user = await auth.findUserByEmail(email);
  let created = false;
  if (!user) {
    if (!password) {
      throw new HttpError(400, `There's no login for ${email} yet. Enter a starting password to create one.`);
    }
    user = await auth.createUser(email, password);
    created = true;
  } else if (password) {
    await auth.setPassword(user.id, password);
  }

  const existing = await db.select('admin_users', { user_id: `eq.${user.id}`, limit: '1' });
  let admin;
  if (existing[0]) {
    [admin] = await db.update('admin_users', { id: `eq.${existing[0].id}` }, { active: true, email });
  } else {
    admin = await db.insert('admin_users', { user_id: user.id, email, active: true, added_by: addedBy });
  }
  return { admin, created };
}
