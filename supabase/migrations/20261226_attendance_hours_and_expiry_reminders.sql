-- Enforce library attendance hours (7:00 AM - 8:00 PM IST) and auto-generate
-- deduplicated membership expiry / fee reminder notices for students.
-- Safe, additive migration. Review and apply to production when approved.

begin;

-- 1. Enforce 7:00 AM to 8:00 PM IST library hours on self attendance marking (today only).
create or replace function public.library_mark_my_attendance(p_date date default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_student uuid;
  v_now_ist timestamp := now() at time zone 'Asia/Kolkata';
  v_today date := v_now_ist::date;
  v_target date := coalesce(p_date, v_today);
  v_time time := v_now_ist::time;
  v_existing record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select m.student into v_student
  from sl_private.members m
  where m.account = auth.uid();

  if v_student is null then
    return jsonb_build_object(
      'success', false,
      'code', 'NO_MEMBERSHIP',
      'message', 'No active library membership is linked to your account.'
    );
  end if;

  if v_target > v_today then
    return jsonb_build_object(
      'success', false,
      'code', 'FUTURE_DATE',
      'message', 'Attendance cannot be marked for a future date.'
    );
  end if;

  if v_target < v_today then
    return jsonb_build_object(
      'success', false,
      'code', 'PAST_DATE',
      'message', 'Self check-in is available for today only. Contact the library desk for past dates.'
    );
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

  -- Enforce library opening hours: 07:00 AM to 08:00 PM IST.
  if v_time < time '07:00:00' or v_time >= time '20:00:00' then
    return jsonb_build_object(
      'success', false,
      'code', 'OUTSIDE_HOURS',
      'message', 'Attendance is allowed only during library hours (7:00 AM – 8:00 PM IST). Please mark attendance when the library is open.'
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

-- 2. Auto-expiry reminder helper (deduplicated per student, window, and expiry date).
create or replace function public.library_ensure_expiry_notice()
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_student uuid;
  v_student_name text;
  v_seat record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_expiry date;
  v_days integer;
  v_title text;
  v_msg text;
  v_cat text;
begin
  if auth.uid() is null then return false; end if;

  select m.student into v_student
  from sl_private.members m
  where m.account = auth.uid();

  if v_student is null then return false; end if;

  select split_part(coalesce(nullif(trim(name), ''), 'Student'), ' ', 1)
  into v_student_name
  from public.library_students
  where id = v_student;

  -- Latest assigned seat expiry for this student (full day or half day).
  select seat_no,
         greatest(coalesce(full_time_expiry, first_half_expiry, second_half_expiry),
                  coalesce(first_half_expiry, full_time_expiry, second_half_expiry),
                  coalesce(second_half_expiry, full_time_expiry, first_half_expiry)) as expiry_date
  into v_seat
  from public.library_seats
  where full_time_student_id = v_student
     or first_half_student_id = v_student
     or second_half_student_id = v_student
  order by seat_no asc
  limit 1;

  v_expiry := v_seat.expiry_date;
  if v_expiry is null then return false; end if;

  v_days := v_expiry - v_today;

  -- Only remind when expired or within 5 days of expiry.
  if v_days > 5 then return false; end if;

  if v_days < 0 then
    v_cat := 'fee_reminder';
    v_title := 'Membership Expired — Renewal Required';
    v_msg := format(
      'Hi %s, your library membership (Seat #%s) expired on %s (%s day(s) ago). Please renew your plan online or at the desk to continue using your seat.',
      coalesce(v_student_name, 'Student'),
      v_seat.seat_no,
      to_char(v_expiry, 'DD Mon YYYY'),
      abs(v_days)
    );
  elsif v_days = 0 then
    v_cat := 'renewal';
    v_title := 'Membership Expires Today';
    v_msg := format(
      'Hi %s, your library membership (Seat #%s) expires today (%s). Please renew now to continue without interruption.',
      coalesce(v_student_name, 'Student'),
      v_seat.seat_no,
      to_char(v_expiry, 'DD Mon YYYY')
    );
  else
    v_cat := 'renewal';
    v_title := format('Fee Reminder: %s Day(s) Remaining', v_days);
    v_msg := format(
      'Hi %s, your library membership (Seat #%s) expires on %s (%s day(s) remaining). Please renew early to continue without interruption.',
      coalesce(v_student_name, 'Student'),
      v_seat.seat_no,
      to_char(v_expiry, 'DD Mon YYYY'),
      v_days
    );
  end if;

  -- Deduplicate: do not create the same notice category+title for this student within 3 days.
  if exists (
    select 1 from public.library_notices n
    where n.audience = 'student'
      and n.target_student_id = v_student
      and n.title = v_title
      and n.created_at >= now() - interval '3 days'
  ) then
    return false;
  end if;

  insert into public.library_notices (audience, target_student_id, title, message, category, created_by)
  values ('student', v_student, v_title, v_msg, v_cat, null);

  return true;
end;
$$;
revoke all on function public.library_ensure_expiry_notice() from public, anon;
grant execute on function public.library_ensure_expiry_notice() to authenticated;

commit;

notify pgrst, 'reload schema';
