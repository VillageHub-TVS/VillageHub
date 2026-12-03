# Partner portal

This is a small JavaScript website served by Node.js. It has no third-party dependencies and does not use React Native.

## Run locally

Install Node.js 22.9 or newer, then from this folder run:

```powershell
npm start
```

Open [http://localhost:3000](http://localhost:3000). The server redirects to the login page. Use `npm run dev` to restart the server automatically when its files change.

The listening port can be changed with the `PORT` environment variable.
The demo starts without a `.env` file. Database-backed operating hours require
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which can be set in the shell or in `Partner/.env`.

## Email scraper page

Open [http://localhost:3000/email-scraper](http://localhost:3000/email-scraper) (also in the sidebar). From there you can:

- add and remove websites in the website table
- run `mobile/email scraper/scrape_contacts.py` across every website and watch its progress
- see the emails it found (read from `mobile/email scraper/contacts.csv`)
- optionally add new emails to the Supabase `contacts` table

The scraper needs Python 3 with its packages installed:

```powershell
pip install requests beautifulsoup4 python-dotenv
```

If Python isn't on your PATH as `python`, set `PYTHON` (for example `PYTHON=py`) in `Partner/.env`.

### Where the website table lives

- **Supabase** – used when `SUPABASE_URL` and `SUPABASE_KEY` (or `SUPABASE_SERVICE_ROLE_KEY`) are set in `Partner/.env` or `mobile/email scraper/.env`. The table defaults to `websites`; change it with `WEBSITES_TABLE`. It needs at least these columns:

  ```sql
  create table websites (
    id bigint generated always as identity primary key,
    url text not null unique,
    name text,
    created_at timestamptz not null default now()
  );
  ```

- **CSV** – otherwise, `mobile/email scraper/websites.csv`.

Set `WEBSITES_SOURCE=csv` or `WEBSITES_SOURCE=supabase` to choose explicitly. The same Supabase keys enable the "add to contacts table" option.

### API

The page uses a small JSON API under `/api`, shaped like the endpoints `mobile/app/(admin)/scrape-contacts.tsx` expects, so the mobile admin screen can use it by setting `EXPO_PUBLIC_API_URL=http://<your-computer's-IP>:3000/api`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/websites` | List websites |
| POST | `/api/websites` | Add `{ url, name? }` |
| DELETE | `/api/websites/:id` | Remove a website |
| POST | `/api/scrape-contacts` | Start a scrape `{ maxPages?, top?, upload? }` |
| GET | `/api/scrape-contacts/:job_id` | Scrape progress |
| GET | `/api/contacts` | Results from the last run |

These routes have no login, so only run the portal on a trusted network.
