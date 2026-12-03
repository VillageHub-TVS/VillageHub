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

Partner logins use `create_organization_account`, `verify_organization_login`, and `set_organization_password`. Passwords are stored as bcrypt hashes, and only the service role can call these functions. `partner_accounts` links a Supabase Auth user to an organization as an alternative sign-in path.

Partners log in with their organization email. The username is the email, trimmed and lowercased: the `organizations_sync_username` trigger rewrites `username` whenever a row's email is inserted or changed, so the two cannot drift apart, and `organizations_username_key` keeps emails unique. `create_organization_account` therefore takes the email and no username. Passwords must be at least 8 characters and include a number (at most 72 bytes, the bcrypt limit); `assert_organization_password` enforces this for both account functions.

Rows created before the trigger existed keep their old username until their email is next written. To list them, and then sync them by rewriting each email in place:

```sql
select id, name, username, email from organizations
where email is not null and username is distinct from lower(btrim(email));

update organizations set email = email
where email is not null and username is distinct from lower(btrim(email));
```

The update fails on `organizations_username_key` if two organizations share an email; resolve those by hand first.

The sample organization in the test data logs in as `partner@example.com`. It has no password; set one with `set_organization_password`. Re-running `002` on a database seeded by an earlier version renames the old `sample-partner` username in place.

There is no password-reset email yet. The portal's "Forgot password?" page tells partners to contact a VillageHub admin, who resets the password with:

```sql
select set_organization_password(
  (select id from organizations where username = lower('<organization email>')), '<new password>');
```
