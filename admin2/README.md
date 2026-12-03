# admin2 — VillageHub admin site (Supabase)

A small admin website, separate from the mobile app and from Firebase. It has:

- **Sign in** with a Supabase account. Only accounts listed in the `admin_users` table get in.
- **Resource Manager**: add and remove websites in the `websites` table, run the email scraper over them, see the emails it found and past runs.
- **Admins**: add or remove other admins.

No npm packages are needed; it runs on plain Node.js 18 or newer.

## 1. Create the tables

In the Supabase dashboard open **SQL Editor → New query**, paste the contents of `supabase/schema.sql`, and press **Run**. It creates `admin_users`, `websites`, `scrape_runs`, and `contacts` (if you don't already have one).

## 2. Add your keys

Copy `.env.example` to `.env` and fill it in from **Project Settings → API** in Supabase:

```
SUPABASE_URL=https://xxxx.supabase.co
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

The service-role key bypasses all security rules. It only lives in this `.env` (which git ignores); the browser never sees it.

## 3. Make yourself the first admin

From this folder:

```powershell
npm run make-admin -- you@example.com --password "ChooseAStrongPassword"
```

This creates the Supabase login if it doesn't exist (or resets its password if it does) and adds it to `admin_users`. Leave off `--password` for someone who already has a Supabase login. To take access away:

```powershell
npm run make-admin -- someone@example.com --remove
```

After the first admin, you can add others from the **Admins** page instead.

## 4. Run it

```powershell
npm start
```

Open [http://localhost:4000](http://localhost:4000) and sign in. Pages:

- http://localhost:4000/resources — Resource Manager
- http://localhost:4000/admins — Admins

Change the port with `PORT=` in `.env`.

## Email scraper

The scraper is `scraper/scrape_contacts.py` (a copy of the one in `mobile/email scraper`). It needs Python 3:

```powershell
pip install requests beautifulsoup4 python-dotenv
```

If `python` doesn't start Python 3 on your computer, add `PYTHON=py` to `.env`. Each run saves results to `data/contacts.csv` and logs the run in `scrape_runs`. Tick **"Also add new emails to the contacts table"** to insert new emails into Supabase `contacts` (existing emails are skipped).

## Files

| Path | What it is |
|---|---|
| `server.js` | Web server and API |
| `lib/supabase.js` | Supabase calls and admin checks |
| `lib/scraper.js` | Runs the scraper and tracks progress |
| `public/` | The web pages |
| `scripts/make-admin.js` | Command-line admin tool |
| `supabase/schema.sql` | Table definitions |
| `scraper/scrape_contacts.py` | Email scraper |
