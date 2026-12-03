-- admin2 tables. Run this once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
--
-- Only the admin2 server touches these tables, using the service-role key, so row level
-- security is turned on with no policies: the public anon key can't read or write them.

-- Who may sign in to admin2. Logins themselves are Supabase Auth users.
create table if not exists public.admin_users (
  id          bigint generated always as identity primary key,
  user_id     uuid not null unique references auth.users (id) on delete cascade,
  email       text not null,
  active      boolean not null default true,
  added_by    uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Websites the email scraper visits.
create table if not exists public.websites (
  id          bigint generated always as identity primary key,
  url         text not null unique,
  name        text,
  added_by    uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Contacts the scraper finds (filled when "add to contacts table" is ticked).
-- If you already have a contacts table, this line is skipped; it needs name, email, active.
create table if not exists public.contacts (
  id          bigint generated always as identity primary key,
  name        text,
  email       text not null unique,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- History of scraper runs.
create table if not exists public.scrape_runs (
  id              uuid primary key default gen_random_uuid(),
  started_by      uuid references auth.users (id) on delete set null,
  started_by_email text,
  status          text not null default 'running' check (status in ('running', 'completed', 'failed')),
  message         text,
  websites_count  integer,
  emails_found    integer,
  uploaded        boolean not null default false,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz
);

-- If any of these tables already existed before admin2, make sure they have the columns it uses.
alter table public.websites    add column if not exists name text;
alter table public.websites    add column if not exists added_by uuid references auth.users (id) on delete set null;
alter table public.websites    add column if not exists created_at timestamptz not null default now();
alter table public.admin_users add column if not exists active boolean not null default true;
alter table public.admin_users add column if not exists added_by uuid references auth.users (id) on delete set null;
alter table public.admin_users add column if not exists created_at timestamptz not null default now();
alter table public.contacts    add column if not exists name text;
alter table public.contacts    add column if not exists active boolean not null default true;

alter table public.admin_users enable row level security;
alter table public.websites    enable row level security;
-- contacts is left alone here in case other apps already read it with the anon key.
-- If nothing else uses it, you can also run:  alter table public.contacts enable row level security;
alter table public.scrape_runs enable row level security;

-- Let the server's secret (service_role) key use these tables. Newer Supabase projects
-- don't grant this automatically for tables created in SQL.
grant usage on schema public to service_role;
grant all on table public.admin_users, public.websites, public.contacts, public.scrape_runs to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Make the API see any new columns straight away.
notify pgrst, 'reload schema';
