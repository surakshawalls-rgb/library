-- Staging candidate. Requires a verified, server-assigned library_role in app_metadata.
-- Never populate from raw_user_meta_data. Rehearse on a schema copy before release.
begin;
set local lock_timeout='3s';
create schema sl_private;
revoke all on schema sl_private from public, anon, authenticated;
create table sl_private.members (
  account uuid primary key references auth.users(id) on delete cascade,
  student uuid unique not null references public.library_students(id) on delete restrict
);
alter table sl_private.members enable row level security;
revoke all on sl_private.members from public, anon, authenticated;

create function public.library_staff_role() returns text
language sql stable security definer set search_path='' as $$
 select raw_app_meta_data->>'library_role' from auth.users where id=auth.uid()
 and coalesce(raw_app_meta_data->>'library_suspended','false')='false'
 and (banned_until is null or banned_until <= now())
 and raw_app_meta_data->>'library_role' in ('su','admin','library_manager','editor')
$$;
revoke all on function public.library_staff_role() from public,anon;
grant execute on function public.library_staff_role() to authenticated;

do $$
declare t text; condition text;
begin
 foreach t in array array['library_students','library_seats','library_fee_payments',
   'library_attendance','library_expenses','library_cash_ledger','library_complaints','library_registration_requests']
 loop
   condition := case when t='library_complaints' then 'public.library_staff_role() in (''su'',''admin'')'
                     else 'public.library_staff_role() is not null' end;
   execute format('alter table public.%I enable row level security', t);
   execute format('revoke all on public.%I from public,anon,authenticated',t);
   execute format('grant select,insert,update,delete on public.%I to authenticated',t);
   -- A restrictive check also constrains already existing permissive policies.
   execute format('create policy sl_staff on public.%I for all to authenticated using (%s) with check (%s)',t,condition,condition);
   execute format('create policy sl_read on public.%I as restrictive for select to authenticated using (%s)',t,condition);
   execute format('create policy sl_update on public.%I as restrictive for update to authenticated using (%s) with check (%s)',t,condition,condition);
   execute format('create policy sl_delete on public.%I as restrictive for delete to authenticated using (%s)',t,condition);
   if t='library_registration_requests' then
     execute 'grant insert on public.library_registration_requests to anon';
     -- Keep the existing public INSERT check, and disallow client approval.
     execute 'create policy sl_pending on public.library_registration_requests as restrictive for insert to anon,authenticated with check (status=''pending'' and payment_verified is false and assigned_seat_no is null and approved_student_id is null and reviewed_by is null and reviewed_at is null)';
   else
     execute format('create policy sl_insert on public.%I as restrictive for insert to authenticated with check (%s)',t,condition);
   end if;
 end loop;
end $$;
alter view public.library_complaints_with_details set (security_invoker=true);
revoke all on public.library_complaints_with_details from public,anon;
alter function public.approve_library_registration_request(uuid,integer,uuid,numeric,numeric,text,text) security invoker;
revoke execute on function public.approve_library_registration_request(uuid,integer,uuid,numeric,numeric,text,text) from public,anon;
grant execute on function public.approve_library_registration_request(uuid,integer,uuid,numeric,numeric,text,text) to authenticated;
-- Server-only transport logs are read through authorized Edge Functions.
revoke all on public.whatsapp_message_logs,public.whatsapp_message_events from public,anon,authenticated;
alter table public.user_push_tokens enable row level security;
revoke all on public.user_push_tokens from public,anon,authenticated;
grant select,insert,update,delete on public.user_push_tokens to authenticated;
create policy sl_device on public.user_push_tokens for all to authenticated
 using(user_id=auth.uid()::text) with check(user_id=auth.uid()::text);
create policy sl_device_limit on public.user_push_tokens as restrictive for all to authenticated
 using(user_id=auth.uid()::text) with check(user_id=auth.uid()::text);
alter table public.notifications enable row level security;
create policy sl_inbox_limit on public.notifications as restrictive for all to authenticated
 using(user_id::text=auth.uid()::text) with check(user_id::text=auth.uid()::text);

create function public.library_self_summary() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('owner',auth.uid(),'member',(
   select jsonb_build_object('id',s.id,'seat',seat.seat_no,'shift',seat.shift,
     'expiry',seat.expiry,'active',coalesce(s.status='active' and seat.expiry >= (now() at time zone 'Asia/Kolkata')::date,false),
     'due',case when s.payment_pending then s.pending_payment_amount else 0 end,
     'attendance',coalesce((select jsonb_agg(jsonb_build_object('date',a.date,'status',a.status) order by a.date desc)
       from public.library_attendance a where a.student_id=s.id),'[]'::jsonb),
     'fees',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'amount_paid',p.amount_paid,'payment_date',p.payment_date,
       'payment_mode',p.payment_mode,'valid_until',p.valid_until) order by p.payment_date desc)
       from public.library_fee_payments p where p.student_id=s.id),'[]'::jsonb))
   from sl_private.members m join public.library_students s on s.id=m.student
   left join lateral (
     select l.seat_no,d.shift,d.expiry from public.library_seats l
     cross join lateral (values (l.full_time_student_id,l.full_time_expiry,'Full day'),
       (l.first_half_student_id,l.first_half_expiry,'Morning'),
       (l.second_half_student_id,l.second_half_expiry,'Evening')) d(student,expiry,shift)
     where d.student=s.id order by d.expiry desc nulls last,l.seat_no limit 1
   ) seat on true where m.account=auth.uid()
 )) from auth.users u where u.id=auth.uid() and coalesce(u.raw_app_meta_data->>'library_suspended','false')='false'
   and (u.banned_until is null or u.banned_until<=now())
$$;
revoke all on function public.library_self_summary() from public,anon;
grant execute on function public.library_self_summary() to authenticated;
commit;
