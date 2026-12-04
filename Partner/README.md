# Partner portal

This is a small JavaScript website served by Node.js. It has no third-party dependencies and does not use React Native.

- `frontend/` contains the browser pages, shared UI modules, and frontend tests. Every module here is served to browsers, so it must never hold secrets.
- `backend/` contains the HTTP server, sessions, the account and operating-hours APIs, and their tests. Nothing in this folder is ever served to browsers.

## Run locally

Install Node.js 22.9 or newer, then from this folder run:

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). The server redirects to the overview page, or to the log in page when you are signed out. Use `npm run dev` to restart the server automatically when its files change.

`npm start` and `npm run dev` read settings from `Partner/.env` when that file exists (never commit it); they can also be set in the shell:

| Variable | Required | What it does |
|---|---|---|
| `SUPABASE_URL` | Yes | The Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | The service role key. It stays on the server; no browser script can read it. |
| `SESSION_SECRET` | In production | At least 32 random characters used to sign session cookies, for example from `openssl rand -base64 48`. Without it a random secret is used and everyone is signed out when the server restarts. Changing it signs everyone out. |
| `NODE_ENV` | No | `production` requires `SESSION_SECRET` and marks the session cookie `Secure`, so the portal must then be served over HTTPS. |
| `TRUST_PROXY` | No | `true` when the portal runs behind a reverse proxy that sets `X-Forwarded-For`, so login rate limits apply per visitor instead of to the proxy. |
| `PORT` | No | The listening port (default 3000). |

Without the Supabase variables the pages still load, but logging in and saving fail.

## Partner accounts

Partners sign up at `/create-account` and log in at `/login` with their organization email and password. Creating the account (step 1) signs them in, and step 2 saves the weekly hours for that signed-in organization. Every other portal page requires a session and sends signed-out visitors to `/login`. The operating hours and date override APIs only ever read or change the signed-in organization's data.

Sessions are signed, HttpOnly, SameSite=Lax cookies. "Remember me" keeps the session for 30 days; otherwise it ends when the browser closes, and after 12 hours at most. State-changing API requests from other sites are refused (the browser's `Origin` must match the `Host` header, so a reverse proxy has to forward the original `Host`), and failed logins are rate limited per address and per email (10 per 15 minutes, kept in memory). There is no password-reset email yet: `/forgot-password` tells partners to ask a VillageHub admin, who follows the repository's top-level `backend/README.md`.

## Tests

```powershell
npm test
```
