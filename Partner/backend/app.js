// Partner/backend/app.js
// Server-side only. Routes pages, page scripts (from ../frontend), and the JSON APIs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAuthApi } from './auth-api.js';
import { createOperatingHoursApi } from './operating-hours-api.js';
import { sendJson } from './http.js';

const directory = path.dirname(fileURLToPath(import.meta.url));
export const FRONTEND_DIRECTORY = path.join(directory, '..', 'frontend');
const LOGO_PATH = path.join(directory, '..', '..', 'images', 'TVS_logo.png');

// access: "member" pages need a session; "guest" pages send signed-in
// partners to the overview; "public" pages are open to everyone.
// layout: "standalone" pages render without the sidebar.
export const routes = {
  '/overview': { page: 'overview', title: 'Overview', access: 'member' },
  '/calendar': { page: 'calendar', title: 'Calendar', access: 'member' },
  '/edit-date': { page: 'edit-date', title: 'Edit hours and location', access: 'member' },
  '/weekly-operation-hours': { page: 'weekly-operation-hours', title: 'Weekly operating hours', access: 'member' },
  '/inbox': { page: 'inbox', title: 'Inbox', access: 'member' },
  '/organization-detail': { page: 'organization-detail', title: 'Organization', access: 'member' },
  '/edit-organizations': { page: 'edit-organizations', title: 'Edit organization detail', access: 'member' },
  '/set-operating-hours': {
    page: 'set-operating-hours', title: 'Set operating hours', access: 'member', layout: 'standalone',
  },
  '/create-account': { page: 'create-account', title: 'Create account', access: 'public', layout: 'standalone' },
  '/forgot-password': { page: 'forgot-password', title: 'Forgot password', access: 'public', layout: 'standalone' },
  '/login': { page: 'login', title: 'Log in', access: 'guest', layout: 'standalone' },
};

// Browser modules the server may send from ../frontend. Server-side modules live in this folder and must never be listed.
export const scripts = new Set([
  'sidebar.js',
  'portal-api.js',
  'auth-ui.js',
  'organization-fields.js',
  'overview.js',
  'calendar.js',
  'calendar-schedule.js',
  'edit-date.js',
  'weekly-operation-hours.js',
  'inbox.js',
  'organization-detail.js',
  'edit-organizations.js',
  'login.js',
  'create-account.js',
  'forgot-password.js',
  'set-operating-hours.js',
]);

const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function sendPage(res, route) {
  const sidebar = route.layout === 'standalone' ? '' : '<aside class="sidebar" id="sidebar"></aside>';
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(route.title)} | Partner portal</title>
  </head>
  <body data-page="${route.page}">
    <div class="app-shell">
      ${sidebar}
      <main class="page-content" id="page-content"></main>
    </div>
    <script type="module" src="/${route.page}.js"></script>
  </body>
</html>`;
  res.writeHead(200, PAGE_HEADERS);
  res.end(html);
}

function sendFile(res, filePath, contentType, label) {
  fs.readFile(filePath, (error, contents) => {
    if (error) {
      console.error(`Unable to serve ${label}:`, error.message);
      res.writeHead(500);
      res.end(`Unable to load ${label}`);
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' });
    res.end(contents);
  });
}

export function createRequestHandler({ db, sessions, loginLimiter, signupLimiter, trustProxy = false }) {
  const authApi = createAuthApi({ db, sessions, loginLimiter, signupLimiter, trustProxy });
  const operatingHoursApi = createOperatingHoursApi({ db, sessions });

  return function handleRequest(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;

    if (pathname === '/api/operating-hours') {
      operatingHoursApi.handle(req, res);
      return;
    }
    if (pathname === '/api/date-override') {
      operatingHoursApi.handleDateOverride(req, res, url);
      return;
    }
    if (authApi.handles(pathname)) {
      authApi.handle(req, res, pathname);
      return;
    }
    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Not found.' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Method not allowed');
      return;
    }

    if (pathname === '/') {
      redirect(res, '/overview');
      return;
    }

    const route = routes[pathname];
    if (route) {
      const signedIn = sessions.read(req) !== null;
      if (route.access === 'member' && !signedIn) {
        redirect(res, `/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      if (route.access === 'guest' && signedIn) {
        redirect(res, '/overview');
        return;
      }
      sendPage(res, route);
      return;
    }

    if (pathname === '/images/TVS_logo.png') {
      sendFile(res, LOGO_PATH, 'image/png', 'logo');
      return;
    }

    const filename = path.basename(pathname);
    if (!scripts.has(filename) || pathname !== `/${filename}`) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    sendFile(res, path.join(FRONTEND_DIRECTORY, filename), 'text/javascript; charset=utf-8', filename);
  };
}
