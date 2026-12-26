-- Additive student portal RPCs for Suraksha Library 2.0.
-- Safe: creates NO destructive drops, keeps existing admin/manufacturing access intact.

begin;

create schema if not exists sl_private;
revoke all on schema sl_private from public, anon, authenticated;

create table if not exists sl_private.members (
  account uuid primary key references auth.users(id) on delete cascade,
  student uuid unique not null references public.library_students(id) on delete restrict
);
alter table sl_private.members enable row level security;
revoke all on sl_private.members from public, anon, authenticated;

-- Backfill verified links from existing library_viewer accounts where library_student_id matches a real student row.
insert into sl_private.members (account, student)
select distinct on (s.id) u.id, s.id
from auth.users u
join public.library_students s
  on (u.raw_user_meta_data->>'library_student_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and s.id = (u.raw_user_meta_data->>'library_student_id')::uuid
where u.raw_user_meta_data->>'role' = 'library_viewer'
order by s.id, u.created_at desc
on conflict do nothing;

-- 1. Privacy-safe read-only seat availability (occupancy booleans ONLY — zero PII).
create or replace function public.library_seat_availability()
returns table (
  seat_no integer,
  full_day_occupied boolean,
  morning_occupied boolean,
  evening_occupied boolean
)
language sql stable security definer set search_path = '' as $$
  select
    s.seat_no,
    (s.full_time_student_id is not null and (s.full_time_expiry is null or s.full_time_expiry >= (now() at time zone 'Asia/Kolkata')::date)) as full_day_occupied,
    (s.first_half_student_id is not null and (s.first_half_expiry is null or s.first_half_expiry >= (now() at time zone 'Asia/Kolkata')::date)) as morning_occupied,
    (s.second_half_student_id is not null and (s.second_half_expiry is null or s.second_half_expiry >= (now() at time zone 'Asia/Kolkata')::date)) as evening_occupied
  from public.library_seats s
  where auth.uid() is not null
  order by s.seat_no;
$$;
revoke all on function public.library_seat_availability() from public, anon;
grant execute on function public.library_seat_availability() to authenticated;

-- 2. Authenticated student's own membership, seat, dues, attendance, and fee history.
create or replace function public.library_self_summary()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'owner', auth.uid(),
    'member', (
      select jsonb_build_object(
        'id', s.id,
        'seat', seat.seat_no,
        'shift', seat.shift,
        'expiry', seat.expiry,
        'active', coalesce(s.status = 'active' and (seat.expiry is null or seat.expiry >= (now() at time zone 'Asia/Kolkata')::date), false),
        'due', case when s.payment_pending then coalesce(s.pending_payment_amount, 0) else 0 end,
        'attendance', coalesce((
          select jsonb_agg(
            jsonb_build_object('date', a.date, 'status', a.status, 'check_in_time', a.check_in_time)
            order by a.date desc
          )
          from public.library_attendance a
          where a.student_id = s.id
        ), '[]'::jsonb),
        'fees', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'id', p.id,
              'amount_paid', p.amount_paid,
              'payment_date', p.payment_date,
              'payment_mode', p.payment_mode,
              'valid_until', p.valid_until
            )
            order by p.payment_date desc
          )
          from public.library_fee_payments p
          where p.student_id = s.id
        ), '[]'::jsonb)
      )
      from sl_private.members m
      join public.library_students s on s.id = m.student
      left join lateral (
        select l.seat_no, d.shift, d.expiry
        from public.library_seats l
        cross join lateral (
          values
            (l.full_time_student_id, l.full_time_expiry, 'Full day'),
            (l.first_half_student_id, l.first_half_expiry, 'Morning'),
            (l.second_half_student_id, l.second_half_expiry, 'Evening')
        ) d(student, expiry, shift)
        where d.student = s.id
        order by d.expiry desc nulls last, l.seat_no
        limit 1
      ) seat on true
      where m.account = auth.uid()
    )
  )
  from auth.users u
  where u.id = auth.uid()
    and coalesce(u.raw_app_meta_data->>'library_suspended', 'false') = 'false'
    and (u.banned_until is null or u.banned_until <= now());
$$;
revoke all on function public.library_self_summary() from public, anon;
grant execute on function public.library_self_summary() to authenticated;

-- 3. Self-service attendance marking for the signed-in student only.
create or replace function public.library_mark_my_attendance(p_date date default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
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
    return jsonb_build_object('success', false, 'message', 'No active library membership linked to your account.');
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

commit;

select count(*) as linked_students from sl_private.members;
