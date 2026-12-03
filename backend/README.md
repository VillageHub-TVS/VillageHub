# Backend
- The behind the scenes...

## :React Set up (don't do this if there is already a little villagehub folder): 
# Backend setup (Node.js, NOT Python)
cd backend
npm init -y
npm install express cors dotenv firebase-admin nodemailer node-cron

### Work here only if you need node.js!
##

## Supabase database

The schema lives in `migrations/`. Both files are safe to run more than once:
a second run changes nothing, and existing tables, columns, and rows are never
dropped or rewritten.

| File | What it does |
|---|---|
| `migrations/001_villagehub_schema.sql` | Resident app tables (one per Firestore collection), partner organization tables, the partner hours and login functions, the email pipeline tables (created only when missing), and row level security |
| `migrations/002_test_seed.sql` | Fictional test data. Run after `001`. Skip it on a production database. |

### Run

In the Supabase dashboard, open SQL Editor, paste `001`, and run it. Then do the same with `002` if you want test data.

Or from a terminal, using the project's connection string (Project Settings → Database):

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/001_villagehub_schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/migrations/002_test_seed.sql
```

### Access

Row level security is on for every table and there are no public policies yet, because the mobile app still signs residents in with Firebase. Use the service role key from a server (the Partner portal does). Never ship it in the mobile app. The schema grants the service role read and write access to its tables explicitly, since newer Supabase projects no longer expose new tables to the API roles; anon and signed-in users get no access.

Partner logins use `create_organization_account`, `verify_organization_login`, and `set_organization_password`. Passwords are stored as bcrypt hashes, and only the service role can call these functions. `partner_accounts` links a Supabase Auth user to an organization as an alternative sign-in path. The sample organization in the test data has no password; set one with `set_organization_password`.

## Mobile clinics on the calendar

`calendar-sync.js` copies confirmed `mobile_clinics` for the next 7 days into `calendar_events` (id `mobile-clinic-<clinic id>`). It runs hourly and at startup (set `CALENDAR_SYNC_CRON=off` to disable), or on demand with `GET /api/calendars/sync` (`?days=N`, `?dry_run=true`). Clinics that are changed or no longer confirmed are updated or removed. The sync needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

The mobile app reads and creates calendar events in Supabase through `/api/calendars/events`; set `EXPO_PUBLIC_BACKEND_URL` in `mobile/` to the backend's address. The backend verifies Firebase sign-in tokens using `FIREBASE_PROJECT_ID` (or `VITE_FIREBASE_PROJECT_ID`). To create an event, the signed-in Firebase user's UID must exist in Supabase `users` with `role = 'admin'` or `is_admin = true`. Existing Firestore calendar events are not automatically copied. Bookings and gardening slots still use Firestore.
