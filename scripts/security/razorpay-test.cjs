const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const id = (n) => '00000000-0000-4000-8000-00000000000' + n;

async function test() {
  const db = new PGlite();
  const exec = (sql) => db.exec(sql);
  const scalar = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
  try {
    await exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('fixture.account', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated, service_role;
      create table auth.users(id uuid primary key, raw_app_meta_data jsonb, banned_until timestamptz);
      insert into auth.users values
        ('${id(1)}', '{}', null),
        ('${id(2)}', '{}', null),
        ('${id(3)}', '{"library_role":"admin"}', null);
      create table library_students(
        id uuid primary key,
        status text,
        payment_pending bool default false,
        pending_payment_amount numeric default 0,
        updated_at timestamptz default now()
      );
      create table library_seats(
        seat_no int primary key,
        full_time_student_id uuid,
        full_time_expiry date,
        first_half_student_id uuid,
        first_half_expiry date,
        second_half_student_id uuid,
        second_half_expiry date,
        updated_at timestamptz default now()
      );
      create table library_fee_payments(
        id uuid primary key default gen_random_uuid(),
        student_id uuid,
        seat_no int,
        shift_type text,
        amount_paid int,
        payment_date date,
        valid_from date,
        valid_until date,
        payment_mode text,
        transaction_reference text,
        notes text
      );
      create table library_cash_ledger(
        id uuid primary key default gen_random_uuid(),
        date date,
        type text,
        category text,
        amount int,
        description text,
        payment_mode text,
        reference_id uuid
      );
      create table library_expenses(id int);
      create table library_attendance(student_id uuid, date date, status text);
      create table library_complaints(id int);
      create view library_complaints_with_details as select * from library_complaints;
      create table library_registration_requests(
        status text,
        payment_verified bool default false,
        assigned_seat_no int,
        approved_student_id uuid,
        reviewed_by uuid,
        reviewed_at timestamp
      );
      create policy public_submit on library_registration_requests for insert to authenticated, anon with check(true);
      create function approve_library_registration_request(uuid,integer,uuid,numeric,numeric,text,text)
        returns void language sql security definer as $$ insert into library_cash_ledger(type,category,amount) values ('receipt','fee',1) $$;
      create table notifications(user_id uuid);
      create table user_push_tokens(user_id text);
      create table whatsapp_message_logs(id int);
      create table whatsapp_message_events(id int);
      grant all on all tables in schema public to authenticated, service_role;

      insert into library_students values
        ('${id(5)}', 'active', true, 1500, now()),
        ('${id(6)}', 'active', true, 500, now());
      insert into library_seats values
        (12, null, null, '${id(5)}', current_date + 30, null, null, now()),
        (13, null, null, null, null, null, null, now()),
        (14, '${id(6)}', current_date + 15, null, null, null, null, now());
    `);

    await exec(fs.readFileSync(path.join(__dirname, 'library-roles.sql'), 'utf8'));
    await exec(
      fs.readFileSync(
        path.join(__dirname, '../../supabase/migrations/20261226_razorpay_payments.sql'),
        'utf8'
      )
    );
    await exec(
      `insert into sl_private.members values ('${id(1)}','${id(5)}'),('${id(2)}','${id(6)}')`
    );

    // Seed orders as service_role
    await exec(`
      reset role;
      set role service_role;
      insert into payment_orders(student_id, razorpay_order_id, amount_paise, receipt, payment_purpose, seat_no, shift_type, idempotency_key, created_by)
      values
        ('${id(5)}', 'order_partial_1', 70000, 'LIB_T_001', 'partial_fee', 12, 'first_half', 'idem_1', '${id(1)}'),
        ('${id(5)}', 'order_full_2', 80000, 'LIB_T_002', 'outstanding_fee', 12, 'first_half', 'idem_2', '${id(1)}'),
        ('${id(5)}', 'order_excess_3', 20000, 'LIB_T_003', 'outstanding_fee', 12, 'first_half', 'idem_3', '${id(1)}'),
        ('${id(6)}', 'order_b_1', 50000, 'LIB_T_004', 'outstanding_fee', 14, 'full_time', 'idem_4', '${id(2)}');
    `);

    // RZP-016: authorized stays pending, does NOT modify fee balance
    const authRes = await scalar(
      `select record_verified_razorpay_payment('order_partial_1', 'pay_p1', 70000, 'INR', 'upi', 'authorized', now())`
    );
    assert.equal(authRes.payment_status, 'authorized');
    assert.equal(await scalar(`select pending_payment_amount::int from library_students where id='${id(5)}'`), 1500);
    assert.equal(await scalar(`select count(*)::int from library_fee_payments`), 0);

    // RZP-017 + RZP-025: captured upgrades authorized, posts fee & ledger, remaining = 800
    const cap1 = await scalar(
      `select record_verified_razorpay_payment('order_partial_1', 'pay_p1', 70000, 'INR', 'upi', 'captured', now())`
    );
    assert.equal(cap1.payment_status, 'captured');
    assert.equal(cap1.remaining_balance_paise, 80000);
    assert.match(cap1.receipt_number, /^LIB_REC_/);
    assert.equal(await scalar(`select count(*)::int from library_fee_payments`), 1);
    assert.equal(await scalar(`select count(*)::int from library_cash_ledger`), 1);

    // RZP-021 / RZP-022: duplicate captured call is idempotent (no double posting)
    const dup = await scalar(
      `select record_verified_razorpay_payment('order_partial_1', 'pay_p1', 70000, 'INR', 'upi', 'captured', now())`
    );
    assert.equal(dup.duplicate, true);
    assert.equal(await scalar(`select count(*)::int from library_fee_payments`), 1);
    assert.equal(await scalar(`select count(*)::int from library_cash_ledger`), 1);

    // RZP-040: out-of-order failed event NEVER downgrades captured
    const lateFail = await scalar(
      `select record_verified_razorpay_payment('order_partial_1', 'pay_p1', 70000, 'INR', 'upi', 'failed', now())`
    );
    assert.equal(lateFail.payment_status, 'captured');

    // RZP-019: failed payment on another order does NOT change balance
    const failRes = await scalar(
      `select record_verified_razorpay_payment('order_b_1', 'pay_b_fail', 50000, 'INR', 'card', 'failed', now())`
    );
    assert.equal(failRes.payment_status, 'failed');
    assert.equal(await scalar(`select pending_payment_amount::int from library_students where id='${id(6)}'`), 500);

    // RZP-026: remaining ₹800 clears balance to 0
    const cap2 = await scalar(
      `select record_verified_razorpay_payment('order_full_2', 'pay_p2', 80000, 'INR', 'upi', 'captured', now())`
    );
    assert.equal(cap2.remaining_balance_paise, 0);
    assert.equal(await scalar(`select payment_pending from library_students where id='${id(5)}'`), false);

    // RZP-028: concurrent captured excess payment preserves funds & flags excess
    const excess = await scalar(
      `select record_verified_razorpay_payment('order_excess_3', 'pay_p3', 20000, 'INR', 'upi', 'captured', now())`
    );
    assert.equal(excess.excess_amount_paise, 20000);
    assert.equal(excess.remaining_balance_paise, 0);
    assert.equal(await scalar(`select count(*)::int from library_fee_payments`), 3);

    // RZP-015: amount mismatch rejected
    await assert.rejects(
      scalar(`select record_verified_razorpay_payment('order_b_1', 'pay_bad', 100, 'INR', 'upi', 'captured', now())`),
      /mismatch/i
    );

    // RZP-042: RLS — student A sees only own orders/payments, cannot write, sees privacy-safe seat map
    await exec(`reset role; set fixture.account='${id(1)}'; set role authenticated`);
    assert.equal(await scalar(`select count(*)::int from payment_orders`), 3);
    assert.equal(await scalar(`select count(*)::int from payments`), 3);
    await assert.rejects(
      exec(`insert into payments(student_id, razorpay_payment_id, amount_paise, payment_status, receipt_number) values ('${id(5)}','fake',100,'captured','FAKE')`),
      { code: '42501' }
    );
    await assert.rejects(
      exec(`select record_verified_razorpay_payment('order_b_1','pay_hack',50000,'INR','upi','captured',now())`),
      { code: '42501' }
    );

    // Privacy-safe seat availability returns ONLY booleans, zero student IDs/PII
    const seats = (await db.query(`select * from library_seat_availability()`)).rows;
    assert.equal(seats.length, 3);
    assert.deepEqual(Object.keys(seats[0]).sort(), [
      'evening_occupied',
      'full_day_occupied',
      'morning_occupied',
      'seat_no',
    ]);
    assert.equal(seats[0].morning_occupied, true);
    assert.equal(seats[1].full_day_occupied, false);
    assert.equal(seats[2].full_day_occupied, true);

    // Student B sees only own order
    await exec(`reset role; set fixture.account='${id(2)}'; set role authenticated`);
    assert.equal(await scalar(`select count(*)::int from payment_orders`), 1);
    assert.equal(await scalar(`select count(*)::int from payments`), 0);

    // Admin sees all orders/payments
    await exec(`reset role; set fixture.account='${id(3)}'; set role authenticated`);
    assert.equal(await scalar(`select count(*)::int from payment_orders`), 4);
    assert.equal(await scalar(`select count(*)::int from payments`), 3);

    // Anon denied seat map & payment tables
    await exec(`reset role; set role anon`);
    await assert.rejects(exec(`select * from library_seat_availability()`), { code: '42501' });
    await assert.rejects(exec(`select * from payment_orders`), { code: '42501' });

    console.log('PASS Razorpay SQL transactions, idempotency, partial/excess/out-of-order, RLS, and privacy-safe seat availability');
  } finally {
    await db.close();
  }
}

test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
