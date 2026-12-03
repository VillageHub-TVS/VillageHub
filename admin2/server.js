// admin2 — standalone admin web app backed by Supabase.
// Run:  npm start   (then open http://localhost:4000)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { auth, config, db, getAdmin, grantAdmin, HttpError, missingConfig, root } from './lib/supabase.js';
import { currentJob, getJob, readContacts, startScrape } from './lib/scraper.js';
import { addWebsite, listWebsites, removeWebsite } from './lib/websites.js';
import { automationSummary, getAutomationJob, latestAutomationJobs, startAutomation } from './lib/automation.js';

const port = Number(process.env.PORT) || 4000;
const CLINIC_STATUSES = ['pending_review', 'confirmed', 'needs_update', 'canceled'];
const publicDir = path.join(root, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

// ---------- helpers ----------
function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 64 * 1024) {
        reject(new HttpError(413, 'Request too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new HttpError(400, 'Body must be JSON.'));
      }
    });
    req.on('error', reject);
  });
}

function normalizeUrl(input) {
  const trimmed = String(input ?? '').trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes('.') && /^https?:$/.test(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}

// Cache verified tokens briefly so polling doesn't hit Supabase on every request.
const tokenCache = new Map();
async function requireAdmin(req) {
  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'Please sign in.');
  const cached = tokenCache.get(token);
  if (cached && cached.until > Date.now()) return cached.admin;

  let user;
  try {
    user = await auth.getUser(token);
  } catch (e) {
    throw new HttpError(e.status === 502 ? 502 : 401, e.status === 502 ? e.message : 'Your session has expired. Please sign in again.');
  }
  const admin = await getAdmin(user.id);
  if (!admin) throw new HttpError(403, "This account doesn't have admin access.");
  tokenCache.set(token, { admin, until: Date.now() + 60_000 });
  if (tokenCache.size > 500) tokenCache.delete(tokenCache.keys().next().value);
  return admin;
}

// Simple per-IP limit on sign-in attempts.
const attempts = new Map();
function checkRateLimit(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (list.length >= 10) throw new HttpError(429, 'Too many sign-in attempts. Try again in a few minutes.');
  list.push(now);
  attempts.set(ip, list);
}

const session = (s, admin) => ({
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_at: Math.floor(Date.now() / 1000) + (s.expires_in ?? 3600),
  email: admin.email,
});

// ---------- API ----------
async function handleApi(req, res, parts) {
  const [resource, id] = parts;
  const method = req.method;

  // Public: sign in / refresh
  if (resource === 'auth') {
    if (id === 'login' && method === 'POST') {
      checkRateLimit(req.socket.remoteAddress ?? 'unknown');
      const { email, password } = await readBody(req);
      if (!email || !password) throw new HttpError(400, 'Enter your email and password.');
      let s;
      try {
        s = await auth.signIn(String(email).trim(), String(password));
      } catch (e) {
        if (e.status === 502) throw e;
        throw new HttpError(401, 'Incorrect email or password.');
      }
      const admin = await getAdmin(s.user.id);
      if (!admin) {
        auth.signOut(s.access_token);
        throw new HttpError(403, "This account doesn't have admin access.");
      }
      return send(res, 200, session(s, admin));
    }
    if (id === 'refresh' && method === 'POST') {
      const { refresh_token } = await readBody(req);
      if (!refresh_token) throw new HttpError(400, 'Missing refresh token.');
      let s;
      try {
        s = await auth.refresh(refresh_token);
      } catch {
        throw new HttpError(401, 'Your session has expired. Please sign in again.');
      }
      const admin = await getAdmin(s.user.id);
      if (!admin) throw new HttpError(403, "This account doesn't have admin access.");
      return send(res, 200, session(s, admin));
    }
    if (id === 'logout' && method === 'POST') {
      const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (token) {
        tokenCache.delete(token);
        await auth.signOut(token);
      }
      return send(res, 204);
    }
  }

  // Everything below needs an admin.
  const admin = await requireAdmin(req);

  if (resource === 'me' && method === 'GET') return send(res, 200, { email: admin.email, user_id: admin.user_id });

  if (resource === 'websites') {
    if (!id && method === 'GET') return send(res, 200, await listWebsites());
    if (!id && method === 'POST') {
      const body = await readBody(req);
      const url = normalizeUrl(body.url);
      if (!url) throw new HttpError(400, 'Enter a valid website URL, like example.org.');
      const name = typeof body.name === 'string' ? body.name.trim().slice(0, 200) || null : null;
      return send(res, 201, await addWebsite({ url, name, addedBy: admin.user_id }));
    }
    if (id && method === 'DELETE') {
      await removeWebsite(id);
      return send(res, 204);
    }
  }

  if (resource === 'scrape-contacts') {
    if (!id && method === 'POST') return send(res, 202, await startScrape(await readBody(req), admin));
    if (!id && method === 'GET') return send(res, 200, currentJob());
    if (id && method === 'GET') {
      const job = getJob(id);
      if (!job) throw new HttpError(404, 'Unknown scrape.');
      return send(res, 200, job);
    }
  }

  if (resource === 'scrape-runs' && !id && method === 'GET') {
    return send(res, 200, await db.select('scrape_runs', { order: 'started_at.desc', limit: '10' }).catch(() => []));
  }

  if (resource === 'contacts' && !id && method === 'GET') return send(res, 200, readContacts());

  if (resource === 'clinics') {
    if (!id && method === 'GET') {
      const all = new URL(req.url, 'http://localhost').searchParams.get('all') === '1';
      const params = { order: 'clinic_date.asc.nullslast,start_time.asc.nullslast', limit: '200' };
      if (!all) params.status = 'in.(pending_review,needs_update)';
      return send(res, 200, await db.select('mobile_clinics', params));
    }
    if (id && parts[2] === 'status' && method === 'POST') {
      const { status } = await readBody(req);
      if (!CLINIC_STATUSES.includes(status)) throw new HttpError(400, `Status must be one of: ${CLINIC_STATUSES.join(', ')}.`);
      const updated = await db.update('mobile_clinics', { id: `eq.${id}` }, { status });
      if (!updated.length) throw new HttpError(404, 'Clinic not found.');
      return send(res, 200, updated[0]);
    }
  }

  if (resource === 'automation') {
    if (!id && method === 'GET') return send(res, 200, { summary: await automationSummary(), jobs: latestAutomationJobs() });
    if (id === 'job' && parts[2] && method === 'GET') {
      const job = getAutomationJob(parts[2]);
      if (!job) throw new HttpError(404, 'Unknown job.');
      return send(res, 200, job);
    }
    if ((id === 'send-emails' || id === 'extract') && !parts[2] && method === 'POST') {
      const body = await readBody(req);
      return send(res, 202, startAutomation(id, { preview: body.preview === true }, admin));
    }
  }

  if (resource === 'admins') {
    if (!id && method === 'GET') {
      return send(res, 200, await db.select('admin_users', { select: 'id,user_id,email,active,created_at', active: 'is.true', order: 'created_at.asc' }));
    }
    if (!id && method === 'POST') {
      const { email, password } = await readBody(req);
      const result = await grantAdmin({ email, password: password || undefined, addedBy: admin.user_id });
      return send(res, 201, result);
    }
    if (id && method === 'DELETE') {
      const [target] = await db.select('admin_users', { id: `eq.${id}`, limit: '1' });
      if (!target) throw new HttpError(404, 'Admin not found.');
      if (target.user_id === admin.user_id) throw new HttpError(400, "You can't remove your own admin access.");
      await db.update('admin_users', { id: `eq.${id}` }, { active: false });
      for (const [token, entry] of tokenCache) if (entry.admin.user_id === target.user_id) tokenCache.delete(token);
      return send(res, 204);
    }
  }

  throw new HttpError(404, 'Not found.');
}

// ---------- static files ----------
function serveStatic(res, pathname) {
  // Page links like /resources and /admins (no file extension) all load the app.
  const file = !path.extname(pathname) ? 'index.html' : pathname.slice(1);
  const full = path.join(publicDir, file);
  if (!full.startsWith(publicDir + path.sep) || !types[path.extname(full)]) {
    res.writeHead(404);
    return res.end('Not found');
  }
  fs.readFile(full, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(full)] });
    res.end(data);
  });
}

http
  .createServer(async (req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname.startsWith('/api/')) {
      const parts = pathname.slice(5).split('/').filter(Boolean).map(decodeURIComponent);
      try {
        const missing = missingConfig();
        if (missing.length) throw new HttpError(500, `admin2/.env is missing: ${missing.join(', ')}. See README.md.`);
        await handleApi(req, res, parts);
      } catch (e) {
        const status = e instanceof HttpError && e.status >= 400 ? e.status : 500;
        if (status >= 500) console.error(e);
        send(res, status, { message: e.message || 'Server error.' });
      }
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405);
      return res.end('Method not allowed');
    }
    serveStatic(res, pathname);
  })
  .on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.error(
        `Port ${port} is already in use — admin2 is probably still running in another terminal.\n` +
          'Press Ctrl+C in that terminal, or run this in PowerShell, then try again:\n' +
          `  Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port}).OwningProcess -Force`
      );
      process.exitCode = 1;
    } else {
      throw e;
    }
  })
  .listen(port, () => {
    console.log(`admin2 running at http://localhost:${port}`);
    const missing = missingConfig();
    if (missing.length) console.warn(`Missing in admin2/.env: ${missing.join(', ')} (copy .env.example to .env and fill it in)`);
    else console.log(`Using Supabase project ${config.url}`);
  });
