-- Add check_out_time to library_self_summary() and self-service library_mark_my_checkout().
-- Safe, additive migration. Review and apply to production when approved.

begin;

-- 1. Include check_out_time in student self summary attendance array.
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
            jsonb_build_object(
              'date', a.date,
              'status', a.status,
              'check_in_time', a.check_in_time,
              'check_out_time', a.check_out_time
            )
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

-- 2. Self-service check-out RPC for today's attendance (one check-out per day).
create or replace function public.library_mark_my_checkout(p_date date default null)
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
      'message', 'No library membership is linked to your account.'
    );
  end if;

  if v_target <> v_today then
    return jsonb_build_object(
      'success', false,
      'code', 'WRONG_DATE',
      'message', 'Check-out is available for today only. Contact the library desk for past dates.'
    );
  end if;

  select id, date, status, check_in_time, check_out_time into v_existing
  from public.library_attendance
  where student_id = v_student and date = v_target
  limit 1;

  if not found then
    return jsonb_build_object(
      'success', false,
      'code', 'NOT_CHECKED_IN',
      'message', 'Please check in first before marking check-out.'
    );
  end if;

  if v_existing.check_out_time is not null then
    return jsonb_build_object(
      'success', true,
      'already_checked_out', true,
      'date', v_existing.date,
      'status', v_existing.status,
      'check_in_time', v_existing.check_in_time,
      'check_out_time', v_existing.check_out_time
    );
  end if;

  update public.library_attendance
  set check_out_time = v_time
  where id = v_existing.id and check_out_time is null;

  return jsonb_build_object(
    'success', true,
    'already_checked_out', false,
    'date', v_existing.date,
    'status', v_existing.status,
    'check_in_time', v_existing.check_in_time,
    'check_out_time', v_time
  );
end;
$$;
revoke all on function public.library_mark_my_checkout(date) from public, anon;
grant execute on function public.library_mark_my_checkout(date) to authenticated;

commit;

notify pgrst, 'reload schema';
