-- Personal, strictly private Diary Notes, Events, and To-Do Lists per authenticated user.
-- Each user can ONLY read, insert, update, and delete their own rows (auth.uid() = user_id).
-- Safe, additive migration. Review and apply to production when approved.

begin;

-- 1. Personal Diary & Events table (never shared across users or with public visitors)
create table if not exists public.user_diary_notes (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '',
  folder text not null default 'notes' check (folder in ('notes', 'archive', 'trash')),
  tags text not null default '',
  color text not null default '',
  pinned boolean not null default false,
  blocks jsonb not null default '[]'::jsonb,
  schedule jsonb null,
  version integer not null default 1,
  updated_ms bigint not null default (extract(epoch from now()) * 1000)::bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_user_diary_notes_user_updated on public.user_diary_notes(user_id, updated_ms desc);

alter table public.user_diary_notes enable row level security;

drop policy if exists "Users read own diary notes" on public.user_diary_notes;
create policy "Users read own diary notes"
  on public.user_diary_notes for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own diary notes" on public.user_diary_notes;
create policy "Users insert own diary notes"
  on public.user_diary_notes for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own diary notes" on public.user_diary_notes;
create policy "Users update own diary notes"
  on public.user_diary_notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own diary notes" on public.user_diary_notes;
create policy "Users delete own diary notes"
  on public.user_diary_notes for delete
  using (auth.uid() = user_id);

-- 2. Personal To-Do List table (profile-scoped)
create table if not exists public.user_todos (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  due_date date null,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  is_done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_user_todos_user_created on public.user_todos(user_id, created_at desc);

alter table public.user_todos enable row level security;

drop policy if exists "Users read own todos" on public.user_todos;
create policy "Users read own todos"
  on public.user_todos for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own todos" on public.user_todos;
create policy "Users insert own todos"
  on public.user_todos for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own todos" on public.user_todos;
create policy "Users update own todos"
  on public.user_todos for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own todos" on public.user_todos;
create policy "Users delete own todos"
  on public.user_todos for delete
  using (auth.uid() = user_id);

commit;

notify pgrst, 'reload schema';

-- =============================================================================
-- OPTIONAL pg_cron schedules (run in Supabase SQL Editor after deploying
-- scheduled-student-notifications & setting CRON_SECRET + FIREBASE_SERVICE_ACCOUNT):
--
--   -- 1. Birthday wishes at 06:00 AM IST daily
--   select cron.schedule(
--     'suraksha-birthday-6am-ist',
--     '30 0 * * *',
--     $$select net.http_post(
--         url := 'https://lcwjtwidxihclizliksd.supabase.co/functions/v1/scheduled-student-notifications?type=birthday',
--         headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','YOUR_CRON_SECRET'),
--         body := '{}'::jsonb
--     );$$
--   );
--
--   -- 2. Membership expiry reminders (<=5 days left) at 07:00 AM & 07:00 PM IST daily
--   select cron.schedule(
--     'suraksha-expiry-7am-7pm-ist',
--     '30 1,13 * * *',
--     $$select net.http_post(
--         url := 'https://lcwjtwidxihclizliksd.supabase.co/functions/v1/scheduled-student-notifications?type=expiry',
--         headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','YOUR_CRON_SECRET'),
--         body := '{}'::jsonb
--     );$$
--   );
--
--   -- 3. Check-in reminder at 08:00 AM IST daily
--   select cron.schedule(
--     'suraksha-checkin-8am-ist',
--     '30 2 * * *',
--     $$select net.http_post(
--         url := 'https://lcwjtwidxihclizliksd.supabase.co/functions/v1/scheduled-student-notifications?type=checkin',
--         headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','YOUR_CRON_SECRET'),
--         body := '{}'::jsonb
--     );$$
--   );
--
--   -- 4. Check-in follow-up reminder at 09:30 AM IST if still not checked in
--   select cron.schedule(
--     'suraksha-checkin-followup-930am-ist',
--     '0 4 * * *',
--     $$select net.http_post(
--         url := 'https://lcwjtwidxihclizliksd.supabase.co/functions/v1/scheduled-student-notifications?type=checkin&followup=1',
--         headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','YOUR_CRON_SECRET'),
--         body := '{}'::jsonb
--     );$$
--   );
--
--   -- 5. Check-out reminder at 06:00 PM IST daily
--   select cron.schedule(
--     'suraksha-checkout-6pm-ist',
--     '30 12 * * *',
--     $$select net.http_post(
--         url := 'https://lcwjtwidxihclizliksd.supabase.co/functions/v1/scheduled-student-notifications?type=checkout',
--         headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','YOUR_CRON_SECRET'),
--         body := '{}'::jsonb
--     );$$
--   );
--
--   -- 6. Check-out follow-up reminder at 07:15 PM IST if still not checked out
--   select cron.schedule(
--     'suraksha-checkout-followup-715pm-ist',
--     '45 13 * * *',
--     $$select net.http_post(
--         url := 'https://lcwjtwidxihclizliksd.supabase.co/functions/v1/scheduled-student-notifications?type=checkout&followup=1',
--         headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','YOUR_CRON_SECRET'),
--         body := '{}'::jsonb
--     );$$
--   );
-- =============================================================================
