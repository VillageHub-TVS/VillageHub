-- Fictional test data for VillageHub. Run after 001_villagehub_schema.sql.
--
-- Idempotent: rows that already exist are skipped, so re-running adds nothing
-- and never overwrites edits. Resident-app ids start with "seed-" so they
-- cannot collide with real Firebase document ids.
--
-- The sample organization logs in with its email, partner@example.com, as the
-- username. It has no password, so the seed creates no usable login. To log
-- in as it, set one (at least 8 characters, including a number) with the
-- service role:
--   select set_organization_password(
--     (select id from organizations where username = 'partner@example.com'), '<password>');

begin;

insert into public.sites (id) values
  ('Seed Village')
on conflict (id) do nothing;

insert into public.users (id, name, email, unit_number, site, role, is_admin) values
  ('seed-admin',      'Avery Admin',     'avery.admin@example.com',     'Office', 'Seed Village', 'admin',    true),
  ('seed-resident-1', 'Riley Resident',  'riley.resident@example.com',  '1',      'Seed Village', 'resident', false),
  ('seed-resident-2', 'Jordan Resident', 'jordan.resident@example.com', '2',      'Seed Village', 'resident', false)
on conflict (id) do nothing;

insert into public.bookables (id, site_id, name) values
  ('seed-community-room', 'Seed Village', 'Community Room'),
  ('seed-laundry-room',   'Seed Village', 'Laundry Room')
on conflict (id) do nothing;

insert into public.bookable_types (id, bookable_id, name) values
  ('seed-community-room-meeting', 'seed-community-room', 'Meeting'),
  ('seed-community-room-event',   'seed-community-room', 'Event')
on conflict (id) do nothing;

insert into public.bookings
  (id, user_id, site, reserved_spot, title, description, type, time_slot, check_in, check_out, approved)
values
  ('seed-booking-pending', 'seed-resident-1', 'Seed Village', 'Community Room', 'Book club',
   'Monthly book club meeting', 'Meeting', 'Evening (4PM – 8PM)',
   current_date + 7, current_date + 7, false),
  ('seed-booking-approved', 'seed-resident-2', 'Seed Village', 'Laundry Room', 'Laundry',
   '', '', 'Morning (8AM – 12PM)',
   current_date + 3, current_date + 3, true)
on conflict (id) do nothing;

insert into public.chores (id, site, title, description, assigned_to, assigned_name, due_date) values
  ('seed-chore-trash',  'Seed Village', 'Take out trash and recycling', 'Bins go to the curb by 7 AM.',
   'seed-resident-1', 'Riley Resident', current_date + 2),
  ('seed-chore-garden', 'Seed Village', 'Water the garden', '', null, null, current_date + 4)
on conflict (id) do nothing;

insert into public.chore_week_completions (week_start, user_id, is_completed) values
  (date_trunc('week', current_date)::date, 'seed-resident-2', true)
on conflict (week_start, user_id) do nothing;

insert into public.feedback (id, user_id, site, title, description, category, status, is_completed) values
  ('seed-feedback-awaiting', 'seed-resident-1', 'Seed Village', 'Porch light is out',
   'The light by unit 1 does not turn on.', 'maintenance', 'Awaiting Review', false),
  ('seed-feedback-progress', 'seed-resident-2', 'Seed Village', 'Uneven walkway',
   'Loose paver near the garden gate.', 'safety', 'In Progress', false),
  ('seed-feedback-resolved', 'seed-resident-1', 'Seed Village', 'More garden hours',
   'Could the garden open earlier on weekends?', 'general', 'Resolved', true)
on conflict (id) do nothing;

insert into public.announcements (id, author_id, site, title, description, category, release_date) values
  ('seed-announcement-meeting', 'seed-admin', 'Seed Village', 'Community meeting',
   'Monthly meeting in the community room.', 'general', now())
on conflict (id) do nothing;

insert into public.calendar_events (id, title, description, location, start_date, end_date, created_by) values
  ('seed-event-potluck', 'Potluck dinner', 'Bring a dish to share.', 'Community Room',
   current_date + 10 + time '17:00', current_date + 10 + time '19:00', 'seed-admin')
on conflict (id) do nothing;

insert into public.gardening_slots (id, title, description, plot, date) values
  ('seed-garden-planting', 'Spring planting', 'Seedlings are provided.', 'Plot A1',
   current_date + 5 + time '09:00')
on conflict (id) do nothing;

-- ─── Partner organization ───────────────────────────────────────────────────

-- Earlier versions of this seed used the username 'sample-partner'. Usernames
-- are now the organization email, so that row is renamed in place rather
-- than inserted again: writing its email fires organizations_sync_username.
-- A row whose email was edited keeps the edit and is not renamed.
update public.organizations
set email = 'partner@example.com'
where lower(username) = 'sample-partner'
  and (email is null or lower(btrim(email)) = 'partner@example.com')
  and not exists (
    select 1 from public.organizations where lower(username) = 'partner@example.com'
  );

-- organizations_sync_username sets the username from the email.
insert into public.organizations (name, email, phone_number, category, location, description)
select 'Sample Community Clinic', 'partner@example.com', '555-0100',
       'Health', '100 Example Street', 'Fictional partner organization for testing.'
where not exists (
  select 1 from public.organizations
  where lower(username) in ('partner@example.com', 'sample-partner')
);

insert into public.organization_hours_settings (organization_id, timezone)
select id, 'America/Los_Angeles'
from public.organizations
where lower(username) = 'partner@example.com'
on conflict (organization_id) do nothing;

insert into public.organization_weekly_hours (organization_id, day_of_week, opens_at, closes_at)
select o.id, d.day_of_week, time '09:00', time '17:00'
from public.organizations o
cross join generate_series(1, 5) as d(day_of_week)
where lower(o.username) = 'partner@example.com'
  and not exists (
    select 1 from public.organization_weekly_hours h where h.organization_id = o.id
  );

insert into public.organization_date_overrides (organization_id, override_date, is_closed, note)
select o.id, make_date(extract(year from current_date)::int, 12, 25), true, 'Closed for the holiday'
from public.organizations o
where lower(o.username) = 'partner@example.com'
  and not exists (
    select 1 from public.organization_date_overrides x where x.organization_id = o.id
  );

insert into public.organization_messages (organization_id, sender_type, sender_id, subject, body)
select o.id, 'admin', 'seed-admin', 'Welcome to VillageHub',
       'Please confirm your weekly hours before the end of the month.'
from public.organizations o
where lower(o.username) = 'partner@example.com'
  and not exists (
    select 1 from public.organization_messages m where m.organization_id = o.id
  );

commit;
