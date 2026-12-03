# Partner portal

This is a small JavaScript website served by Node.js. It has no third-party dependencies and does not use React Native.

- `frontend/` contains the browser pages, shared UI modules, and frontend tests.
- `backend/` contains the HTTP server and the Supabase operating-hours API.

## Run locally

Install Node.js 22.9 or newer, then from this folder run:

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). The server redirects to the login page. Use `npm run dev` to restart the server automatically when its files change.

The listening port can be changed with the `PORT` environment variable.
The demo starts without a `.env` file. Database-backed operating hours require
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which can be set in the shell or in `Partner/.env`.
