-- VillageHub Supabase schema: resident app tables (mirroring the Firestore
-- collections), partner organization tables, and the email pipeline tables.
--
-- Idempotent: safe to run any number of times, on an empty database or on one
-- that already has some of these tables (for example the earlier
-- organizations draft or the partner hours tables). Missing tables, columns,
-- keys, indexes, and checks are added; existing tables, columns, and rows are
-- never dropped, and existing column values are never rewritten. Everything
-- runs in one transaction, so a failure applies nothing.
--
-- Run in the Supabase SQL editor, or: psql "$DATABASE_URL" -f 001_villagehub_schema.sql

begin;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ─── Session-only helpers (pg_temp is dropped when the session ends) ────────

create or replace function pg_temp.ensure_constraint(target regclass, constraint_name text, definition text)
returns void
language plpgsql
as $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = target and conname = constraint_name
  ) then
    execute format('alter table %s add constraint %I %s', target, constraint_name, definition);
  end if;
end;
$$;

create or replace function pg_temp.ensure_primary_key(target regclass, key_columns text)
returns void
language plpgsql
as $$
begin
  if not exists (
    select 1 from pg_constraint where conrelid = target and contype = 'p'
  ) then
    execute format('alter table %s add primary key (%s)', target, key_columns);
  end if;
end;
$$;

-- create or replace cannot change a function's argument names or return type,
-- so any other public overload with the same name is dropped first.
create or replace function pg_temp.drop_other_overloads(
  function_name text,
  keep_identity_args text,
  keep_return_type regtype
)
returns void
language plpgsql
as $$
declare
  overload regprocedure;
begin
  for overload in
    select p.oid::regprocedure
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = function_name
      and (
        pg_get_function_identity_arguments(p.oid) <> keep_identity_args
        or p.prorettype <> keep_return_type
      )
  loop
    execute format('drop function %s', overload);
  end loop;
end;
$$;

-- ─── Timestamp triggers ──────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.set_modified_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.modified_at := now();
  return new;
end;
$$;

-- ═══ Resident app (Firestore collections) ═══════════════════════════════════

-- sites (Firestore: sites; the document id is the site name)
create table if not exists public.sites ();
alter table public.sites
  add column if not exists id text not null,
  add column if not exists created_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.sites', 'id');

-- users (Firestore: users; id is the Firebase Auth uid)
create table if not exists public.users ();
alter table public.users
  add column if not exists id text not null,
  add column if not exists name text not null default '',
  add column if not exists email text not null,
  add column if not exists unit_number text not null default '',
  add column if not exists site text not null default '',
  add column if not exists role text not null default 'resident',
  add column if not exists is_admin boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.users', 'id');
select pg_temp.ensure_constraint('public.users', 'users_role_check',
  $c$check (role in ('resident', 'admin'))$c$);
create unique index if not exists users_email_key on public.users (lower(email));
create index if not exists users_site_idx on public.users (site);
create or replace trigger users_set_updated_at
  before update on public.users
  for each row execute function public.set_updated_at();

-- bookables (Firestore: sites/{site}/bookables)
create table if not exists public.bookables ();
alter table public.bookables
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists site_id text not null,
  add column if not exists name text not null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.bookables', 'id');
select pg_temp.ensure_constraint('public.bookables', 'bookables_site_id_fkey',
  'foreign key (site_id) references public.sites (id) on update cascade on delete cascade');
select pg_temp.ensure_constraint('public.bookables', 'bookables_site_id_name_key',
  'unique (site_id, name)');
create or replace trigger bookables_set_updated_at
  before update on public.bookables
  for each row execute function public.set_updated_at();

-- bookable_types (Firestore: sites/{site}/bookables/{room}/types)
create table if not exists public.bookable_types ();
alter table public.bookable_types
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists bookable_id text not null,
  add column if not exists name text not null,
  add column if not exists created_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.bookable_types', 'id');
select pg_temp.ensure_constraint('public.bookable_types', 'bookable_types_bookable_id_fkey',
  'foreign key (bookable_id) references public.bookables (id) on delete cascade');
select pg_temp.ensure_constraint('public.bookable_types', 'bookable_types_bookable_id_name_key',
  'unique (bookable_id, name)');

-- bookings (Firestore: booking)
create table if not exists public.bookings ();
alter table public.bookings
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists user_id text not null,
  add column if not exists site text not null,
  add column if not exists reserved_spot text not null,
  add column if not exists title text not null default '',
  add column if not exists description text not null default '',
  add column if not exists category text not null default 'general',
  add column if not exists type text not null default '',
  add column if not exists time_slot text not null default '',
  add column if not exists check_in timestamptz not null,
  add column if not exists check_out timestamptz not null,
  add column if not exists due_date timestamptz,
  add column if not exists approved boolean not null default false,
  add column if not exists is_completed boolean not null default false,
  add column if not exists notified boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.bookings', 'id');
select pg_temp.ensure_constraint('public.bookings', 'bookings_user_id_fkey',
  'foreign key (user_id) references public.users (id) on delete cascade');
select pg_temp.ensure_constraint('public.bookings', 'bookings_check_out_after_check_in',
  'check (check_out >= check_in)');
create index if not exists bookings_user_id_created_at_idx on public.bookings (user_id, created_at desc);
create index if not exists bookings_site_created_at_idx on public.bookings (site, created_at desc);
create index if not exists bookings_reserved_spot_check_in_idx on public.bookings (reserved_spot, check_in);
create or replace trigger bookings_set_updated_at
  before update on public.bookings
  for each row execute function public.set_updated_at();

-- chores (Firestore: chores)
create table if not exists public.chores ();
alter table public.chores
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists site text not null,
  add column if not exists title text not null,
  add column if not exists description text not null default '',
  add column if not exists assigned_to text,
  add column if not exists assigned_name text,
  add column if not exists due_date timestamptz not null,
  add column if not exists is_completed boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.chores', 'id');
select pg_temp.ensure_constraint('public.chores', 'chores_assigned_to_fkey',
  'foreign key (assigned_to) references public.users (id) on delete set null');
create index if not exists chores_assigned_to_idx on public.chores (assigned_to);
create index if not exists chores_site_due_date_idx on public.chores (site, due_date);
create or replace trigger chores_set_updated_at
  before update on public.chores
  for each row execute function public.set_updated_at();

-- chore_week_completions (Firestore: choreAssignments/{weekStart}/assignments/{uid})
create table if not exists public.chore_week_completions ();
alter table public.chore_week_completions
  add column if not exists week_start date not null,
  add column if not exists user_id text not null,
  add column if not exists is_completed boolean not null default true,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.chore_week_completions', 'week_start, user_id');
select pg_temp.ensure_constraint('public.chore_week_completions', 'chore_week_completions_user_id_fkey',
  'foreign key (user_id) references public.users (id) on delete cascade');
select pg_temp.ensure_constraint('public.chore_week_completions', 'chore_week_completions_week_start_monday',
  'check (extract(isodow from week_start) = 1)');
create or replace trigger chore_week_completions_set_updated_at
  before update on public.chore_week_completions
  for each row execute function public.set_updated_at();

-- feedback (Firestore: feedback)
create table if not exists public.feedback ();
alter table public.feedback
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists user_id text not null,
  add column if not exists site text not null default '',
  add column if not exists title text not null,
  add column if not exists description text not null default '',
  add column if not exists category text not null default 'general',
  add column if not exists type text,
  add column if not exists status text not null default 'Awaiting Review',
  add column if not exists is_completed boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.feedback', 'id');
select pg_temp.ensure_constraint('public.feedback', 'feedback_user_id_fkey',
  'foreign key (user_id) references public.users (id) on delete cascade');
select pg_temp.ensure_constraint('public.feedback', 'feedback_category_check',
  $c$check (category in ('general', 'maintenance', 'safety'))$c$);
select pg_temp.ensure_constraint('public.feedback', 'feedback_status_check',
  $c$check (status in ('Awaiting Review', 'In Progress', 'Resolved'))$c$);
create index if not exists feedback_user_id_created_at_idx on public.feedback (user_id, created_at desc);
create index if not exists feedback_status_created_at_idx on public.feedback (status, created_at desc);
create index if not exists feedback_site_created_at_idx on public.feedback (site, created_at desc);
create or replace trigger feedback_set_updated_at
  before update on public.feedback
  for each row execute function public.set_updated_at();

-- announcements (Firestore: announcements)
create table if not exists public.announcements ();
alter table public.announcements
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists author_id text,
  add column if not exists site text not null default 'TVS',
  add column if not exists title text not null,
  add column if not exists description text not null default '',
  add column if not exists category text not null default 'general',
  add column if not exists release_date timestamptz not null default now(),
  add column if not exists email_sent boolean not null default false,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.announcements', 'id');
select pg_temp.ensure_constraint('public.announcements', 'announcements_author_id_fkey',
  'foreign key (author_id) references public.users (id) on delete set null');
create index if not exists announcements_created_at_idx on public.announcements (created_at desc);
create index if not exists announcements_email_pending_idx on public.announcements (created_at)
  where email_sent = false;
create or replace trigger announcements_set_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();

-- calendar_events (Firestore: calendarEvents)
create table if not exists public.calendar_events ();
alter table public.calendar_events
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists title text not null,
  add column if not exists description text,
  add column if not exists location text,
  add column if not exists start_date timestamptz not null,
  add column if not exists end_date timestamptz not null,
  add column if not exists created_by text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.calendar_events', 'id');
select pg_temp.ensure_constraint('public.calendar_events', 'calendar_events_created_by_fkey',
  'foreign key (created_by) references public.users (id) on delete set null');
select pg_temp.ensure_constraint('public.calendar_events', 'calendar_events_end_after_start',
  'check (end_date >= start_date)');
create index if not exists calendar_events_start_date_idx on public.calendar_events (start_date);
create or replace trigger calendar_events_set_updated_at
  before update on public.calendar_events
  for each row execute function public.set_updated_at();

-- gardening_slots (Firestore: gardeningSlots)
create table if not exists public.gardening_slots ();
alter table public.gardening_slots
  add column if not exists id text not null default gen_random_uuid()::text,
  add column if not exists title text not null,
  add column if not exists description text,
  add column if not exists plot text,
  add column if not exists date timestamptz not null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.gardening_slots', 'id');
create index if not exists gardening_slots_date_idx on public.gardening_slots (date);
create or replace trigger gardening_slots_set_updated_at
  before update on public.gardening_slots
  for each row execute function public.set_updated_at();

-- ═══ Partner organizations ══════════════════════════════════════════════════

-- organizations: extends the earlier draft (backend/migrations/migration.sql).
-- Draft-only columns (password, hours_of_operation) are left in place if they
-- exist but are not created here; logins use password_hash.
create table if not exists public.organizations ();
alter table public.organizations
  add column if not exists id bigint generated by default as identity,
  add column if not exists name text not null,
  add column if not exists category text,
  add column if not exists about text,
  add column if not exists services text[],
  add column if not exists username text,
  add column if not exists password_hash text,
  add column if not exists email text,
  add column if not exists phone_number text,
  add column if not exists location text,
  add column if not exists locations_updated_at timestamptz default now(),
  add column if not exists description text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists modified_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.organizations', 'id');

-- The draft stored phone numbers as bigint and filled columns with
-- placeholder defaults ('Unavailable', 'None', 0). Phone becomes text (values
-- converted as-is) and the placeholder defaults are removed; row values stay.
do $$
declare
  draft_column text;
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations'
      and column_name = 'phone_number' and data_type = 'bigint'
  ) then
    alter table public.organizations alter column phone_number drop default;
    alter table public.organizations alter column phone_number type text using phone_number::text;
  end if;

  for draft_column in
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'organizations'
      and column_name in ('name', 'password', 'email', 'phone_number', 'category', 'hours_of_operation', 'location')
      and column_default is not null
  loop
    execute format('alter table public.organizations alter column %I drop default', draft_column);
  end loop;
end;
$$;

create unique index if not exists organizations_username_key
  on public.organizations (lower(username)) where username is not null;
create or replace trigger organizations_set_modified_at
  before update on public.organizations
  for each row execute function public.set_modified_at();

-- Partners log in with their organization email, so the username is always
-- the trimmed, lowercased email. Every insert or update that sets an email
-- rewrites username to match; rows without an email keep their username.
create or replace function public.sync_organization_username()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email := nullif(lower(btrim(new.email)), '');
  if new.email is not null then
    new.username := new.email;
  end if;
  return new;
end;
$$;

create or replace trigger organizations_sync_username
  before insert or update of email, username on public.organizations
  for each row execute function public.sync_organization_username();

-- organization_hours_settings: one time zone per organization (read by Partner/operating-hours-api.js)
create table if not exists public.organization_hours_settings ();
alter table public.organization_hours_settings
  add column if not exists organization_id bigint not null,
  add column if not exists timezone text not null default 'America/Los_Angeles',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.organization_hours_settings', 'organization_id');
select pg_temp.ensure_constraint('public.organization_hours_settings', 'organization_hours_settings_organization_id_fkey',
  'foreign key (organization_id) references public.organizations (id) on delete cascade');
create or replace trigger organization_hours_settings_set_updated_at
  before update on public.organization_hours_settings
  for each row execute function public.set_updated_at();

-- organization_weekly_hours: open ranges per weekday, 0 = Sunday
create table if not exists public.organization_weekly_hours ();
alter table public.organization_weekly_hours
  add column if not exists id bigint generated by default as identity,
  add column if not exists organization_id bigint not null,
  add column if not exists day_of_week smallint not null,
  add column if not exists opens_at time not null,
  add column if not exists closes_at time not null,
  add column if not exists created_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.organization_weekly_hours', 'id');
select pg_temp.ensure_constraint('public.organization_weekly_hours', 'organization_weekly_hours_organization_id_fkey',
  'foreign key (organization_id) references public.organizations (id) on delete cascade');
select pg_temp.ensure_constraint('public.organization_weekly_hours', 'organization_weekly_hours_day_of_week_check',
  'check (day_of_week between 0 and 6)');
select pg_temp.ensure_constraint('public.organization_weekly_hours', 'organization_weekly_hours_closes_after_opens',
  'check (closes_at > opens_at)');
select pg_temp.ensure_constraint('public.organization_weekly_hours', 'organization_weekly_hours_range_key',
  'unique (organization_id, day_of_week, opens_at)');

-- organization_date_overrides: one-off closures or changed hours/location on a date
create table if not exists public.organization_date_overrides ();
alter table public.organization_date_overrides
  add column if not exists id bigint generated by default as identity,
  add column if not exists organization_id bigint not null,
  add column if not exists override_date date not null,
  add column if not exists is_closed boolean not null default false,
  add column if not exists opens_at time,
  add column if not exists closes_at time,
  add column if not exists location text,
  add column if not exists note text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.organization_date_overrides', 'id');
select pg_temp.ensure_constraint('public.organization_date_overrides', 'organization_date_overrides_organization_id_fkey',
  'foreign key (organization_id) references public.organizations (id) on delete cascade');
select pg_temp.ensure_constraint('public.organization_date_overrides', 'organization_date_overrides_hours_check',
  'check (
     (is_closed and opens_at is null and closes_at is null)
     or (not is_closed and opens_at is not null and closes_at is not null and closes_at > opens_at)
   )');
create unique index if not exists organization_date_overrides_closed_key
  on public.organization_date_overrides (organization_id, override_date) where is_closed;
create unique index if not exists organization_date_overrides_open_key
  on public.organization_date_overrides (organization_id, override_date, opens_at) where not is_closed;
create or replace trigger organization_date_overrides_set_updated_at
  before update on public.organization_date_overrides
  for each row execute function public.set_updated_at();

-- organization_messages: partner inbox (one message per row, no threads)
create table if not exists public.organization_messages ();
alter table public.organization_messages
  add column if not exists id bigint generated by default as identity,
  add column if not exists organization_id bigint not null,
  add column if not exists sender_type text not null,
  add column if not exists sender_id text not null,
  add column if not exists subject text not null default '',
  add column if not exists body text not null,
  add column if not exists read_at timestamptz,
  add column if not exists created_at timestamptz not null default now();
select pg_temp.ensure_primary_key('public.organization_messages', 'id');
select pg_temp.ensure_constraint('public.organization_messages', 'organization_messages_organization_id_fkey',
  'foreign key (organization_id) references public.organizations (id) on delete cascade');
select pg_temp.ensure_constraint('public.organization_messages', 'organization_messages_sender_type_check',
  $c$check (sender_type in ('organization', 'admin'))$c$);
select pg_temp.ensure_constraint('public.organization_messages', 'organization_messages_body_not_blank',
  $c$check (length(btrim(body)) > 0)$c$);
create index if not exists organization_messages_organization_id_created_at_idx
  on public.organization_messages (organization_id, created_at desc);
create index if not exists organization_messages_unread_idx
  on public.organization_messages (organization_id) where read_at is null;

-- partner_accounts: links a Supabase Auth user to the organization they manage
create table if not exists public.partner_accounts ();
alter table public.partner_accounts
  add column if not exists user_id uuid not null,
  add column if not exists organization_id bigint not null;
select pg_temp.ensure_primary_key('public.partner_accounts', 'user_id');
select pg_temp.ensure_constraint('public.partner_accounts', 'partner_accounts_user_id_fkey',
  'foreign key (user_id) references auth.users (id) on delete cascade');
select pg_temp.ensure_constraint('public.partner_accounts', 'partner_accounts_organization_id_fkey',
  'foreign key (organization_id) references public.organizations (id)');

-- ═══ Email pipeline (backend/email-automation) ══════════════════════════════
-- Owned by the email pipeline: each table, and claim_pending_emails, is
-- created only when missing, so existing objects, grants, and rows are never
-- touched.

do $$
begin
  if to_regclass('public.contacts') is null then
    create table public.contacts (
      id uuid not null default gen_random_uuid() primary key,
      name text not null,
      email text not null unique,
      active boolean not null default false,
      created_at timestamptz not null default now(),
      rank smallint,
      website text,
      organization text
    );
    alter table public.contacts enable row level security;
    grant select, insert, update, delete on public.contacts to service_role;
  end if;

  if to_regclass('public.incoming_emails') is null then
    create table public.incoming_emails (
      id uuid not null default gen_random_uuid() primary key,
      resend_email_id text not null unique,
      sender_email text not null,
      subject text,
      body text,
      contact_id uuid references public.contacts (id),
      processing_status text not null default 'pending',
      received_at timestamptz,
      created_at timestamptz default now(),
      processing_attempts integer not null default 0,
      claimed_at timestamptz
    );
    alter table public.incoming_emails enable row level security;
    grant select, insert, update on public.incoming_emails to service_role;
  end if;

  if to_regclass('public.email_logs') is null then
    create table public.email_logs (
      id uuid not null default gen_random_uuid() primary key,
      contact_id uuid not null references public.contacts (id),
      target_week date not null,
      status text not null default 'pending'
        check (status in ('pending', 'sent', 'failed')),
      provider_message_id text,
      sent_at timestamptz,
      error_message text,
      created_at timestamptz not null default now(),
      unique (contact_id, target_week)
    );
    alter table public.email_logs enable row level security;
    grant select, insert, update on public.email_logs to service_role;
  end if;

  -- Read by chatbot/ and backend/calendar-sync.js
  if to_regclass('public.mobile_clinics') is null then
    create table public.mobile_clinics (
      id uuid not null default gen_random_uuid() primary key,
      source_email_id uuid not null references public.incoming_emails (id) on delete restrict,
      event_index integer not null,
      clinic_name text,
      clinic_date date,
      start_time time,
      end_time time,
      location text,
      services text[] not null default '{}',
      insurance_required boolean,
      eligibility_notes text,
      status text not null default 'pending_review'
        check (status in ('pending_review', 'confirmed', 'needs_update', 'canceled')),
      created_at timestamptz not null default now(),
      synced_to_firebase_at timestamptz,
      firebase_event_id text,
      unique (source_email_id, event_index)
    );
    alter table public.mobile_clinics enable row level security;
    grant select, insert, update on public.mobile_clinics to service_role;
  end if;

  if to_regclass('public.websites') is null then
    create table public.websites (
      id bigint generated by default as identity primary key,
      created_at timestamptz not null default now(),
      "website url" text
    );
    comment on table public.websites is 'websites to scrape emails from';
    alter table public.websites enable row level security;
  end if;

  if to_regprocedure('public.claim_pending_emails()') is null then
    execute $fn$
      create function public.claim_pending_emails()
      returns setof public.incoming_emails
      language plpgsql
      security definer
      set search_path = ''
      as $body$
begin
    return query
    with selected as (
        select e.id
        from public.incoming_emails e
        where (
            e.processing_status = 'pending'
            or (
                e.processing_status = 'processing'
                and e.claimed_at < now() - interval '15 minutes'
            )
        )
        and e.processing_attempts < 3
        order by e.created_at
        for update skip locked
        limit 10
    )
    update public.incoming_emails e
    set
        processing_status = 'processing',
        processing_attempts = e.processing_attempts + 1,
        claimed_at = now()
    from selected
    where e.id = selected.id
    returning e.*;
end;
$body$
    $fn$;
    revoke execute on function public.claim_pending_emails() from public, anon, authenticated;
    grant execute on function public.claim_pending_emails() to service_role;
  end if;
end;
$$;

-- ═══ Partner functions (service role only) ══════════════════════════════════

-- Replaces an organization's weekly hours in one transaction. Called by
-- Partner/operating-hours-api.js as rpc/save_weekly_hours.
select pg_temp.drop_other_overloads('save_weekly_hours', 'p_org bigint, p_timezone text, p_days jsonb', 'void');
create or replace function public.save_weekly_hours(p_org bigint, p_timezone text, p_days jsonb)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from organizations where id = p_org) then
    raise exception 'Organization % does not exist.', p_org using errcode = 'P0002';
  end if;
  if not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone: %.', p_timezone using errcode = '22023';
  end if;
  if jsonb_typeof(p_days) is distinct from 'array' then
    raise exception 'Expected one entry for each of the 7 days.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_days) <> 7
     or (select count(distinct d->>'day_of_week') from jsonb_array_elements(p_days) d) <> 7
     or exists (select 1 from jsonb_array_elements(p_days) d where (d->>'day_of_week') !~ '^[0-6]$') then
    raise exception 'Expected one entry for each of the 7 days.' using errcode = '22023';
  end if;

  insert into organization_hours_settings (organization_id, timezone)
  values (p_org, p_timezone)
  on conflict (organization_id) do update set timezone = excluded.timezone;

  delete from organization_weekly_hours where organization_id = p_org;

  insert into organization_weekly_hours (organization_id, day_of_week, opens_at, closes_at)
  select p_org, (d->>'day_of_week')::smallint, (r->>'opens_at')::time, (r->>'closes_at')::time
  from jsonb_array_elements(p_days) d
  cross join lateral jsonb_array_elements(
    case when (d->>'is_open')::boolean then coalesce(d->'ranges', '[]'::jsonb) else '[]'::jsonb end
  ) r;

  if exists (
    select 1 from organization_weekly_hours
    where organization_id = p_org
    group by day_of_week
    having count(*) > 3
  ) then
    raise exception 'At most 3 time ranges are allowed per day.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from organization_weekly_hours a
    join organization_weekly_hours b
      on b.organization_id = a.organization_id
     and b.day_of_week = a.day_of_week
     and b.id > a.id
     and a.opens_at < b.closes_at
     and b.opens_at < a.closes_at
    where a.organization_id = p_org
  ) then
    raise exception 'Time ranges overlap.' using errcode = '22023';
  end if;
end;
$$;

-- Password rule for partner logins, shared by the functions below. The
-- Partner portal checks the same rule in Partner/organization-fields.js.
-- bcrypt ignores everything after 72 bytes, so longer passwords are refused.
select pg_temp.drop_other_overloads('assert_organization_password', 'p_password text', 'void');
create or replace function public.assert_organization_password(p_password text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if length(coalesce(p_password, '')) < 8 or p_password !~ '[0-9]' then
    raise exception 'Password must be at least 8 characters and include a number.' using errcode = '22023';
  end if;
  if octet_length(p_password) > 72 then
    raise exception 'Password must be at most 72 bytes.' using errcode = '22023';
  end if;
end;
$$;

-- Creates an organization with a bcrypt-hashed password; returns its id.
-- The username is not a parameter: organizations_sync_username sets it to the
-- normalized email, and a taken email fails on organizations_username_key.
select pg_temp.drop_other_overloads('create_organization_account',
  'p_email text, p_password text, p_name text, p_phone_number text, p_category text, p_location text, p_description text',
  'bigint');
create or replace function public.create_organization_account(
  p_email text,
  p_password text,
  p_name text,
  p_phone_number text default null,
  p_category text default null,
  p_location text default null,
  p_description text default null
)
returns bigint
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  new_id bigint;
begin
  if coalesce(btrim(p_email), '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'A valid organization email is required.' using errcode = '22023';
  end if;
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'Organization name is required.' using errcode = '22023';
  end if;
  perform public.assert_organization_password(p_password);

  insert into organizations (name, email, password_hash, phone_number, category, location, description)
  values (
    btrim(p_name), p_email, crypt(p_password, gen_salt('bf', 10)),
    nullif(btrim(p_phone_number), ''), nullif(btrim(p_category), ''),
    nullif(btrim(p_location), ''), nullif(btrim(p_description), '')
  )
  returning id into new_id;

  return new_id;
end;
$$;

-- Sets or resets an organization's password.
select pg_temp.drop_other_overloads('set_organization_password', 'p_organization_id bigint, p_password text', 'void');
create or replace function public.set_organization_password(p_organization_id bigint, p_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
begin
  perform public.assert_organization_password(p_password);

  update organizations
  set password_hash = crypt(p_password, gen_salt('bf', 10))
  where id = p_organization_id;

  if not found then
    raise exception 'Organization % does not exist.', p_organization_id using errcode = 'P0002';
  end if;
end;
$$;

-- Returns the organization id when the username (the organization email) and
-- password match, else null.
select pg_temp.drop_other_overloads('verify_organization_login', 'p_username text, p_password text', 'bigint');
create or replace function public.verify_organization_login(p_username text, p_password text)
returns bigint
language sql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
  select id
  from organizations
  where lower(username) = lower(btrim(p_username))
    and password_hash is not null
    and password_hash = crypt(p_password, password_hash);
$$;

-- Supabase exposes public functions to the anon key by default; these must
-- only be reachable with the service role key. The password functions run as
-- their owner so they can use pgcrypto in the extensions schema.
revoke execute on function public.save_weekly_hours(bigint, text, jsonb) from public, anon, authenticated;
revoke execute on function public.assert_organization_password(text) from public, anon, authenticated;
revoke execute on function public.create_organization_account(text, text, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.set_organization_password(bigint, text) from public, anon, authenticated;
revoke execute on function public.verify_organization_login(text, text) from public, anon, authenticated;
grant execute on function public.save_weekly_hours(bigint, text, jsonb) to service_role;
grant execute on function public.create_organization_account(text, text, text, text, text, text, text) to service_role;
grant execute on function public.set_organization_password(bigint, text) to service_role;
grant execute on function public.verify_organization_login(text, text) to service_role;

-- ═══ Row level security ═════════════════════════════════════════════════════
-- No anon/authenticated policies yet: the mobile app still signs in with
-- Firebase, so Supabase cannot identify residents. The service role bypasses RLS.

alter table public.sites enable row level security;
alter table public.users enable row level security;
alter table public.bookables enable row level security;
alter table public.bookable_types enable row level security;
alter table public.bookings enable row level security;
alter table public.chores enable row level security;
alter table public.chore_week_completions enable row level security;
alter table public.feedback enable row level security;
alter table public.announcements enable row level security;
alter table public.calendar_events enable row level security;
alter table public.gardening_slots enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_hours_settings enable row level security;
alter table public.organization_weekly_hours enable row level security;
alter table public.organization_date_overrides enable row level security;
alter table public.organization_messages enable row level security;
alter table public.partner_accounts enable row level security;

-- ═══ Data API access ════════════════════════════════════════════════════════
-- Newer Supabase projects do not grant read/write on new public tables to the
-- API roles, so the service role key (used by the Partner server) needs
-- explicit grants. anon and authenticated stay without access.

grant select, insert, update, delete on
  public.sites,
  public.users,
  public.bookables,
  public.bookable_types,
  public.bookings,
  public.chores,
  public.chore_week_completions,
  public.feedback,
  public.announcements,
  public.calendar_events,
  public.gardening_slots,
  public.organizations,
  public.organization_hours_settings,
  public.organization_weekly_hours,
  public.organization_date_overrides,
  public.organization_messages,
  public.partner_accounts
to service_role;

commit;
