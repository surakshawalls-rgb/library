-- Candidate only. Keep outside automatic migrations until staging passes.
begin;
set local lock_timeout = '3s';
create schema sl_access_snapshot;
revoke all on schema sl_access_snapshot from public, anon, authenticated;
create table sl_access_snapshot.restore_grants (statement text not null);
revoke all on sl_access_snapshot.restore_grants from public, anon, authenticated;

do $$
declare
  obj record;
  entry record;
  recipient text;
  public_form boolean;
begin
  for obj in
    select c.oid, format('TABLE public.%I',relname) as target,
           relname as name, relacl as acl, false as routine
    from pg_class c where relnamespace='public'::regnamespace
      and relkind in ('r','v','m','p')
      and relname in (
        'supplier_master','purchase_orders','library_fee_payments','purchase_order_items',
        'library_cash_ledger','library_expenses','supplier_payments','wage_payments',
        'raw_materials_purchase','client_payments','client_ledger','whatsapp_message_logs',
        'supplier_invoices','whatsapp_message_events','partner_expense','library_seats',
        'push_notification_queue','user_push_tokens','library_students','firm_cash_ledger',
        'product_recipes','raw_materials_master','finished_goods_inventory','wage_entries',
        'production_entries','material_usage_log','workers_master','partner_master',
        'sales_transactions','yard_loss','partner_settlements','stock_audit_log',
        'partner_finance_monthly_ledger','client_outstanding_view','worker_outstanding_view',
        'supplier_outstanding_summary','purchase_order_summary','pending_purchase_orders',
        'partner_finance_monthly_summary','firm_finance_monthly_summary','library_complaints_with_details',
        'library_attendance','library_complaints','library_registration_requests',
        'device_tokens','notifications','pending_daily_entries','partner_finance_transactions')
    union all
    select p.oid, format('FUNCTION public.%I(%s)',proname,oidvectortypes(proargtypes)),
           proname, coalesce(proacl,acldefault('f',proowner)), true
    from pg_proc p where pronamespace='public'::regnamespace and prosecdef and prokind='f'
      and proname in ('approve_library_registration_request','approve_pending_entry',
        'reject_pending_entry','send_test_notification','create_notification_for_all_users',
        'notify_low_stock','create_notification_for_user','notify_client_changes',
        'notify_worker_changes','notify_student_changes','notify_sales_transaction_changes',
        'notify_library_expense_changes','notify_library_fee_payment_changes',
        'notify_library_attendance_changes','notify_library_seat_changes',
        'notify_library_cash_ledger_changes','notify_production_changes',
        'notify_wage_entry_changes','mark_all_notifications_read','delete_old_notifications')
  loop
    public_form := obj.name='library_registration_requests' and not obj.routine;
    for entry in select * from aclexplode(obj.acl)
      where grantee in (0,'anon'::regrole::oid)
    loop
      if public_form and entry.privilege_type='INSERT' then continue; end if;
      if entry.is_grantable then raise exception 'Review delegated grants on %', obj.target; end if;
      recipient := case when entry.grantee=0 then 'PUBLIC' else 'anon' end;
      insert into sl_access_snapshot.restore_grants values
        (format('GRANT %s ON %s TO %s',entry.privilege_type,obj.target,recipient));
      execute format('REVOKE %s ON %s FROM %s',entry.privilege_type,obj.target,recipient);
    end loop;
    if obj.routine then
      if has_function_privilege('anon',obj.oid,'EXECUTE')
         or not has_function_privilege('authenticated',obj.oid,'EXECUTE')
         or not has_function_privilege('service_role',obj.oid,'EXECUTE') then
        raise exception 'Unexpected function permissions on %',obj.target;
      end if;
    elsif has_table_privilege('anon',obj.oid,'SELECT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       or has_any_column_privilege('anon',obj.oid,'SELECT,UPDATE,REFERENCES')
       or (not public_form and has_any_column_privilege('anon',obj.oid,'INSERT')) then
      raise exception 'Residual anonymous privileges on %',obj.target;
    end if;
  end loop;
  if not has_table_privilege('anon','public.library_registration_requests','INSERT')
     or not (select relrowsecurity from pg_class where oid='public.library_registration_requests'::regclass)
  then raise exception 'Registration requires RLS and INSERT'; end if;
end $$;
commit;
