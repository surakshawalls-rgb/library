-- Suraksha Library 2.0: Razorpay Standard Web Checkout + privacy-safe seat availability
-- Review and test on staging before applying to production.
-- Does NOT drop or overwrite any existing financial records.

begin;

create schema if not exists sl_private;

create sequence if not exists public.payment_receipt_seq start 1;

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.library_students(id) on delete restrict,
  fee_id uuid null,
  razorpay_order_id text not null unique,
  amount_paise integer not null check (amount_paise >= 100),
  currency text not null default 'INR' check (currency = 'INR'),
  receipt text not null unique check (char_length(receipt) <= 40),
  payment_purpose text not null check (
    payment_purpose in (
      'registration_fee',
      'membership_fee',
      'membership_renewal',
      'seat_booking_fee',
      'outstanding_fee',
      'partial_fee'
    )
  ),
  seat_no integer null,
  shift_type text null check (shift_type is null or shift_type in ('full_time', 'first_half', 'second_half', 'registration')),
  valid_from date null,
  valid_until date null,
  status text not null default 'created' check (
    status in ('created', 'authorized', 'paid', 'failed', 'cancelled')
  ),
  idempotency_key text not null unique,
  notes jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_orders_student_id on public.payment_orders(student_id);
create index if not exists idx_payment_orders_status on public.payment_orders(status);
create index if not exists idx_payment_orders_created_at on public.payment_orders(created_at desc);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.library_students(id) on delete restrict,
  fee_id uuid null,
  payment_order_id uuid null references public.payment_orders(id) on delete restrict,
  library_fee_payment_id uuid null references public.library_fee_payments(id) on delete set null,
  razorpay_payment_id text not null unique,
  amount_paise integer not null check (amount_paise > 0),
  excess_amount_paise integer not null default 0 check (excess_amount_paise >= 0),
  currency text not null default 'INR' check (currency = 'INR'),
  payment_method text null,
  payment_source text not null default 'ONLINE_RAZORPAY' check (
    payment_source in (
      'ONLINE_RAZORPAY',
      'OFFLINE_CASH',
      'OFFLINE_UPI',
      'OFFLINE_BANK_TRANSFER',
      'OFFLINE_CHEQUE'
    )
  ),
  payment_status text not null check (
    payment_status in ('created', 'authorized', 'captured', 'failed', 'refunded')
  ),
  receipt_number text not null unique,
  paid_at timestamptz null,
  verified_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_student_id on public.payments(student_id);
create index if not exists idx_payments_order_id on public.payments(payment_order_id);
create index if not exists idx_payments_status on public.payments(payment_status);
create index if not exists idx_payments_paid_at on public.payments(paid_at desc);

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  razorpay_event_id text not null unique,
  event_type text not null,
  processing_status text not null default 'processing' check (
    processing_status in ('processing', 'processed', 'ignored', 'failed')
  ),
  created_at timestamptz not null default now(),
  processed_at timestamptz null
);

-- Helper: return the caller's verified library staff role from server-controlled app_metadata.
create or replace function public.library_staff_role()
returns text
language sql stable security definer set search_path = '' as $$
  select u.raw_app_meta_data->>'library_role'
  from auth.users u
  where u.id = auth.uid()
    and coalesce(u.raw_app_meta_data->>'library_suspended', 'false') = 'false'
    and u.raw_app_meta_data->>'library_role' in ('su', 'admin', 'library_manager', 'editor');
$$;
revoke all on function public.library_staff_role() from public, anon;
grant execute on function public.library_staff_role() to authenticated;

-- Helper: check if the caller is the owner of a given library_students.id
create or replace function public.library_is_student_owner(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from sl_private.members m
    where m.account = auth.uid()
      and m.student = p_student_id
  );
$$;
revoke all on function public.library_is_student_owner(uuid) from public, anon;
grant execute on function public.library_is_student_owner(uuid) to authenticated;

-- Service-role-only helper so Edge Functions verify ownership without exposing sl_private to PostgREST.
create or replace function public.library_verify_student_account(p_account_id uuid, p_student_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from sl_private.members m
    where m.account = p_account_id
      and m.student = p_student_id
  );
$$;
revoke all on function public.library_verify_student_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.library_verify_student_account(uuid, uuid) to service_role;

-- RLS: students read only their own rows; staff read all; ONLY service_role writes online payments.
alter table public.payment_orders enable row level security;
revoke all on public.payment_orders from public, anon, authenticated;
grant select on public.payment_orders to authenticated;
grant all on public.payment_orders to service_role;

drop policy if exists sl_payment_orders_read on public.payment_orders;
create policy sl_payment_orders_read on public.payment_orders
  for select to authenticated
  using (
    public.library_staff_role() is not null
    or public.library_is_student_owner(student_id)
  );

alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select on public.payments to authenticated;
grant all on public.payments to service_role;

drop policy if exists sl_payments_read on public.payments;
create policy sl_payments_read on public.payments
  for select to authenticated
  using (
    public.library_staff_role() is not null
    or public.library_is_student_owner(student_id)
  );

alter table public.payment_webhook_events enable row level security;
revoke all on public.payment_webhook_events from public, anon, authenticated;
grant all on public.payment_webhook_events to service_role;

-- Atomic, idempotent payment recorder invoked ONLY by service_role Edge Functions.
create or replace function public.record_verified_razorpay_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_amount_paise integer,
  p_currency text,
  p_payment_method text,
  p_payment_status text,
  p_paid_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.payment_orders%rowtype;
  v_existing public.payments%rowtype;
  v_student public.library_students%rowtype;
  v_receipt text;
  v_fee_payment_id uuid;
  v_amount_rupees integer;
  v_pending_paise integer;
  v_new_pending_paise integer;
  v_excess_paise integer := 0;
  v_valid_from date;
  v_valid_until date;
  v_shift text;
  v_seat_no integer;
begin
  if p_currency <> 'INR' then
    raise exception 'Unsupported currency: %', p_currency;
  end if;

  select * into v_order
  from public.payment_orders
  where razorpay_order_id = p_razorpay_order_id
  for update;

  if not found then
    raise exception 'Payment order not found';
  end if;

  if p_amount_paise <> v_order.amount_paise then
    raise exception 'Payment amount mismatch';
  end if;

  -- Check if payment_id was already recorded
  select * into v_existing
  from public.payments
  where razorpay_payment_id = p_razorpay_payment_id
  for update;

  if found then
    -- Never downgrade a captured payment because of an older/out-of-order event
    if v_existing.payment_status = 'captured' then
      select * into v_student from public.library_students where id = v_order.student_id;
      return jsonb_build_object(
        'success', true,
        'duplicate', true,
        'payment_status', 'captured',
        'payment_id', v_existing.razorpay_payment_id,
        'order_id', v_order.razorpay_order_id,
        'amount_paid_paise', v_existing.amount_paise,
        'remaining_balance_paise', greatest(0, round(coalesce(v_student.pending_payment_amount, 0) * 100)::integer),
        'excess_amount_paise', v_existing.excess_amount_paise,
        'receipt_number', v_existing.receipt_number
      );
    end if;

    -- Non-captured transition (e.g., refund or delayed capture)
    if p_payment_status = 'refunded' then
      update public.payments set payment_status = 'refunded' where id = v_existing.id;
      return jsonb_build_object(
        'success', true,
        'duplicate', false,
        'payment_status', 'refunded',
        'payment_id', v_existing.razorpay_payment_id,
        'order_id', v_order.razorpay_order_id,
        'amount_paid_paise', v_existing.amount_paise,
        'receipt_number', v_existing.receipt_number
      );
    end if;

    if p_payment_status <> 'captured' then
      return jsonb_build_object(
        'success', true,
        'duplicate', true,
        'payment_status', v_existing.payment_status,
        'payment_id', v_existing.razorpay_payment_id,
        'order_id', v_order.razorpay_order_id,
        'amount_paid_paise', v_existing.amount_paise,
        'receipt_number', v_existing.receipt_number
      );
    end if;
  end if;

  -- Handle non-captured events cleanly without touching fee balance
  if p_payment_status in ('authorized', 'failed') then
    if v_order.status <> 'paid' then
      update public.payment_orders
      set status = case when p_payment_status = 'authorized' then 'authorized'
                        when status = 'authorized' then 'authorized'
                        else 'failed' end,
          updated_at = now()
      where id = v_order.id;
    end if;

    if v_existing.id is null and p_payment_status = 'authorized' then
      v_receipt := 'LIB_PND_' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0');
      insert into public.payments (
        student_id, fee_id, payment_order_id, razorpay_payment_id,
        amount_paise, payment_method, payment_source, payment_status,
        receipt_number
      ) values (
        v_order.student_id, v_order.fee_id, v_order.id, p_razorpay_payment_id,
        p_amount_paise, p_payment_method, 'ONLINE_RAZORPAY', 'authorized',
        v_receipt
      ) on conflict (razorpay_payment_id) do nothing;
    end if;

    select * into v_student from public.library_students where id = v_order.student_id;
    return jsonb_build_object(
      'success', p_payment_status <> 'failed',
      'duplicate', false,
      'payment_status', p_payment_status,
      'payment_id', p_razorpay_payment_id,
      'order_id', v_order.razorpay_order_id,
      'amount_paid_paise', 0,
      'remaining_balance_paise', greatest(0, round(coalesce(v_student.pending_payment_amount, 0) * 100)::integer)
    );
  end if;

  if p_payment_status <> 'captured' then
    raise exception 'Unsupported payment status: %', p_payment_status;
  end if;

  -- Captured: lock student row and compute remaining balance / excess safely
  select * into v_student
  from public.library_students
  where id = v_order.student_id
  for update;

  v_pending_paise := greatest(0, round(coalesce(v_student.pending_payment_amount, 0) * 100)::integer);
  if v_order.payment_purpose in ('outstanding_fee', 'partial_fee') then
    if p_amount_paise > v_pending_paise then
      v_excess_paise := p_amount_paise - v_pending_paise;
      v_new_pending_paise := 0;
    else
      v_new_pending_paise := v_pending_paise - p_amount_paise;
    end if;
  else
    v_new_pending_paise := greatest(0, v_pending_paise - p_amount_paise);
  end if;

  v_amount_rupees := round(p_amount_paise / 100.0)::integer;
  v_valid_from := coalesce(v_order.valid_from, (now() at time zone 'Asia/Kolkata')::date);
  v_valid_until := coalesce(v_order.valid_until, v_valid_from);
  v_shift := coalesce(v_order.shift_type, case when v_order.payment_purpose = 'registration_fee' then 'registration' else 'full_time' end);
  v_seat_no := v_order.seat_no;

  if v_existing.id is not null then
    v_receipt := v_existing.receipt_number;
    if v_receipt like 'LIB_PND_%' then
      v_receipt := 'LIB_REC_' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0');
    end if;
  else
    v_receipt := 'LIB_REC_' || lpad(nextval('public.payment_receipt_seq')::text, 6, '0');
  end if;

  -- Post to existing library_fee_payments table
  insert into public.library_fee_payments (
    student_id, seat_no, shift_type, amount_paid, payment_date,
    valid_from, valid_until, payment_mode, transaction_reference, notes
  ) values (
    v_order.student_id, v_seat_no, v_shift, v_amount_rupees,
    (coalesce(p_paid_at, now()) at time zone 'Asia/Kolkata')::date,
    v_valid_from, v_valid_until, 'upi', p_razorpay_payment_id,
    'Online Razorpay (' || v_order.payment_purpose || ')' ||
      case when v_excess_paise > 0 then ' [EXCESS: Rs ' || (v_excess_paise / 100.0)::text || ']' else '' end
  ) returning id into v_fee_payment_id;

  -- Post to existing library_cash_ledger table
  insert into public.library_cash_ledger (
    date, type, category, amount, description, payment_mode, reference_id
  ) values (
    (coalesce(p_paid_at, now()) at time zone 'Asia/Kolkata')::date,
    'income',
    case when v_order.payment_purpose = 'registration_fee' then 'Registration Fee' else 'Seat Rental' end,
    v_amount_rupees,
    'Online Razorpay ' || v_receipt || ' (' || v_order.razorpay_order_id || ')',
    'upi',
    v_fee_payment_id
  );

  -- Record or upgrade payments row
  if v_existing.id is not null then
    update public.payments
    set payment_status = 'captured',
        payment_method = coalesce(p_payment_method, payment_method),
        library_fee_payment_id = v_fee_payment_id,
        excess_amount_paise = v_excess_paise,
        receipt_number = v_receipt,
        paid_at = coalesce(p_paid_at, now()),
        verified_at = now()
    where id = v_existing.id;
  else
    insert into public.payments (
      student_id, fee_id, payment_order_id, library_fee_payment_id,
      razorpay_payment_id, amount_paise, excess_amount_paise, currency,
      payment_method, payment_source, payment_status, receipt_number,
      paid_at, verified_at
    ) values (
      v_order.student_id, v_order.fee_id, v_order.id, v_fee_payment_id,
      p_razorpay_payment_id, p_amount_paise, v_excess_paise, 'INR',
      p_payment_method, 'ONLINE_RAZORPAY', 'captured', v_receipt,
      coalesce(p_paid_at, now()), now()
    );
  end if;

  -- Update student outstanding balance (and reactivate on renewal capture)
  update public.library_students
  set pending_payment_amount = v_new_pending_paise / 100.0,
      payment_pending = (v_new_pending_paise > 0),
      status = case when v_order.payment_purpose = 'membership_renewal' then 'active' else status end,
      updated_at = now()
  where id = v_order.student_id;

  -- Extend seat expiry only for renewals when explicitly set on the order
  if v_order.payment_purpose = 'membership_renewal' and v_seat_no is not null and v_order.valid_until is not null then
    if v_shift = 'full_time' then
      update public.library_seats
      set full_time_expiry = greatest(coalesce(full_time_expiry, v_order.valid_until), v_order.valid_until),
          updated_at = now()
      where seat_no = v_seat_no and full_time_student_id = v_order.student_id;
    elsif v_shift = 'first_half' then
      update public.library_seats
      set first_half_expiry = greatest(coalesce(first_half_expiry, v_order.valid_until), v_order.valid_until),
          updated_at = now()
      where seat_no = v_seat_no and first_half_student_id = v_order.student_id;
    elsif v_shift = 'second_half' then
      update public.library_seats
      set second_half_expiry = greatest(coalesce(second_half_expiry, v_order.valid_until), v_order.valid_until),
          updated_at = now()
      where seat_no = v_seat_no and second_half_student_id = v_order.student_id;
    end if;
  end if;

  update public.payment_orders
  set status = 'paid', updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'payment_status', 'captured',
    'payment_id', p_razorpay_payment_id,
    'order_id', v_order.razorpay_order_id,
    'amount_paid_paise', p_amount_paise,
    'remaining_balance_paise', v_new_pending_paise,
    'excess_amount_paise', v_excess_paise,
    'receipt_number', v_receipt
  );
end;
$$;

revoke all on function public.record_verified_razorpay_payment(text, text, integer, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_verified_razorpay_payment(text, text, integer, text, text, text, timestamptz) to service_role;

-- Privacy-safe read-only seat availability for authenticated students.
-- Returns occupancy booleans ONLY — never student IDs, names, mobiles, or payment details.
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

commit;
