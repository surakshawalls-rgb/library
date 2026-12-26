-- Fix library_mark_my_attendance trigger search_path + add private/announcement library_notices system.
-- Safe, additive migration. Does NOT touch existing admin notifications or manufacturing tables.

begin;

-- 1. Fix search_path so existing notify_library_attendance_changes() trigger can resolve public.library_students.
create or replace function public.library_mark_my_attendance(p_date date default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_student uuid;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_target date := coalesce(p_date, v_today);
  v_time time := (now() at time zone 'Asia/Kolkata')::time;
  v_existing record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select m.student into v_student
  from sl_private.members m
  where m.account = auth.uid();

  if v_student is null then
    return jsonb_build_object('success', false, 'message', 'No active library membership is linked to your account.');
  end if;

  if v_target > v_today then
    return jsonb_build_object('success', false, 'message', 'You cannot mark attendance for a future date.');
  end if;

  select id, date, status, check_in_time into v_existing
  from public.library_attendance
  where student_id = v_student and date = v_target
  limit 1;

  if found then
    return jsonb_build_object(
      'success', true,
      'already_marked', true,
      'date', v_existing.date,
      'status', v_existing.status,
      'check_in_time', v_existing.check_in_time
    );
  end if;

  insert into public.library_attendance (student_id, date, check_in_time, status)
  values (v_student, v_target, v_time, 'present');

  return jsonb_build_object(
    'success', true,
    'already_marked', false,
    'date', v_target,
    'status', 'present',
    'check_in_time', v_time
  );
end;
$$;
revoke all on function public.library_mark_my_attendance(date) from public, anon;
grant execute on function public.library_mark_my_attendance(date) to authenticated;

-- 2. Dedicated library_notices table for announcements & personal student reminders (no WhatsApp dependency).
create table if not exists public.library_notices (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('all', 'student')),
  target_student_id uuid null references public.library_students(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  message text not null check (char_length(trim(message)) between 1 and 2000),
  category text not null default 'announcement' check (category in ('announcement', 'fee_reminder', 'renewal', 'holiday', 'personal', 'general')),
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_library_notices_audience_created on public.library_notices(audience, created_at desc);
create index if not exists idx_library_notices_student_created on public.library_notices(target_student_id, created_at desc);

create table if not exists public.library_notice_reads (
  notice_id uuid not null references public.library_notices(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notice_id, user_id)
);

alter table public.library_notices enable row level security;
alter table public.library_notice_reads enable row level security;
revoke all on public.library_notices from public, anon, authenticated;
revoke all on public.library_notice_reads from public, anon, authenticated;

-- 3. Student/self RPC: returns ONLY global announcements + the caller's OWN personal notices.
create or replace function public.library_my_notices(p_limit integer default 50)
returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (
    select m.student as student_id
    from sl_private.members m
    where m.account = auth.uid()
  )
  select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
  from (
    select
      n.id,
      n.audience,
      n.title,
      n.message,
      n.category,
      n.created_at,
      (r.user_id is not null) as is_read
    from public.library_notices n
    left join public.library_notice_reads r
      on r.notice_id = n.id and r.user_id = auth.uid()
    where auth.uid() is not null
      and (
        n.audience = 'all'
        or n.target_student_id in (select student_id from me)
      )
    order by n.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 100))
  ) q;
$$;
revoke all on function public.library_my_notices(integer) from public, anon;
grant execute on function public.library_my_notices(integer) to authenticated;

-- 4. Mark a notice read for the caller only.
create or replace function public.library_mark_notice_read(p_notice_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_student uuid;
begin
  if auth.uid() is null then return false; end if;
  select m.student into v_student from sl_private.members m where m.account = auth.uid();

  if not exists (
    select 1 from public.library_notices n
    where n.id = p_notice_id
      and (n.audience = 'all' or n.target_student_id = v_student)
  ) then
    return false;
  end if;

  insert into public.library_notice_reads (notice_id, user_id)
  values (p_notice_id, auth.uid())
  on conflict do nothing;
  return true;
end;
$$;
revoke all on function public.library_mark_notice_read(uuid) from public, anon;
grant execute on function public.library_mark_notice_read(uuid) to authenticated;

-- 5. Staff RPC: send an announcement to all students OR personal notice(s) to selected student(s).
create or replace function public.library_send_notice(
  p_title text,
  p_message text,
  p_category text default 'announcement',
  p_target_student_ids uuid[] default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_count integer := 0;
  v_sid uuid;
begin
  select raw_app_meta_data->>'library_role' into v_role
  from auth.users
  where id = auth.uid()
    and coalesce(raw_app_meta_data->>'library_suspended', 'false') = 'false';

  if v_role not in ('su', 'admin', 'library_manager', 'editor') then
    return jsonb_build_object('success', false, 'message', 'Only library staff can send notices.');
  end if;

  if coalesce(trim(p_title), '') = '' or coalesce(trim(p_message), '') = '' then
    return jsonb_build_object('success', false, 'message', 'Title and message are required.');
  end if;

  if p_category not in ('announcement', 'fee_reminder', 'renewal', 'holiday', 'personal', 'general') then
    p_category := 'announcement';
  end if;

  if p_target_student_ids is null or array_length(p_target_student_ids, 1) is null then
    insert into public.library_notices (audience, title, message, category, created_by)
    values ('all', left(trim(p_title), 140), left(trim(p_message), 2000), p_category, auth.uid());
    v_count := 1;
  else
    foreach v_sid in array p_target_student_ids loop
      if exists (select 1 from public.library_students where id = v_sid) then
        insert into public.library_notices (audience, target_student_id, title, message, category, created_by)
        values ('student', v_sid, left(trim(p_title), 140), left(trim(p_message), 2000), p_category, auth.uid());
        v_count := v_count + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('success', true, 'sent', v_count);
end;
$$;
revoke all on function public.library_send_notice(text, text, text, uuid[]) from public, anon;
grant execute on function public.library_send_notice(text, text, text, uuid[]) to authenticated;

-- 6. Staff RPC: list sent notices with recipient name (never visible to students).
create or replace function public.library_list_sent_notices(p_limit integer default 50)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text;
begin
  select raw_app_meta_data->>'library_role' into v_role
  from auth.users where id = auth.uid();
  if v_role not in ('su', 'admin', 'library_manager', 'editor') then
    return '[]'::jsonb;
  end if;

  return (
    select coalesce(jsonb_agg(row_to_json(q) order by q.created_at desc), '[]'::jsonb)
    from (
      select
        n.id,
        n.audience,
        n.target_student_id,
        s.name as target_student_name,
        n.title,
        n.message,
        n.category,
        n.created_at
      from public.library_notices n
      left join public.library_students s on s.id = n.target_student_id
      order by n.created_at desc
      limit greatest(1, least(coalesce(p_limit, 50), 100))
    ) q
  );
end;
$$;
revoke all on function public.library_list_sent_notices(integer) from public, anon;
grant execute on function public.library_list_sent_notices(integer) to authenticated;

commit;

notify pgrst, 'reload schema';
