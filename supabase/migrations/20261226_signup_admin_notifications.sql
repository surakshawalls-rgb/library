-- Notify all Admin & Super Admin users when a new membership registration request is submitted.
-- Safe, additive migration. Review and apply to production when approved.

begin;

create or replace function public.notify_admins_on_registration_request()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_admin_id uuid;
  v_shift text := coalesce(nullif(trim(replace(new.requested_shift_type, '_', ' ')), ''), 'Membership');
  v_name text := coalesce(nullif(trim(new.name), ''), 'A new student');
begin
  for v_admin_id in
    select u.id
    from auth.users u
    where u.raw_app_meta_data->>'library_role' in ('su', 'admin')
      and coalesce(u.raw_app_meta_data->>'library_suspended', 'false') = 'false'
  loop
    insert into public.notifications (user_id, title, content, type, data, is_read)
    values (
      v_admin_id,
      'New Registration Request',
      format('%s (%s) applied for membership and is waiting for approval.', v_name, initcap(v_shift)),
      'info',
      jsonb_build_object(
        'route', '/admin/registration-requests',
        'request_id', new.id,
        'applicant_name', v_name,
        'shift', v_shift
      ),
      false
    );
  end loop;
  return new;
end;
$$;

drop trigger if exists trg_notify_admins_on_registration_request on public.library_registration_requests;
create trigger trg_notify_admins_on_registration_request
  after insert on public.library_registration_requests
  for each row
  execute function public.notify_admins_on_registration_request();

commit;
