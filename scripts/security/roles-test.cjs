const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const id = (n) => '00000000-0000-4000-8000-00000000000' + n;
async function test() {
  const db = new PGlite();
  const exec = (sql) => db.exec(sql);
  const scalar = async (sql) => Object.values((await db.query(sql)).rows[0])[0];
  try {
    await exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('fixture.account',true),'')::uuid $$;
 grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key,raw_app_meta_data jsonb,banned_until timestamptz);
 insert into auth.users values ('${id(1)}','{}',null),('${id(2)}','{}',null),('${id(
      3
    )}','{"library_role":"library_manager"}',null),('${id(4)}','{}',null);
 create table library_students(id uuid primary key,status text,payment_pending bool,pending_payment_amount numeric);
 create table library_seats(seat_no int,full_time_student_id uuid,full_time_expiry date,first_half_student_id uuid,first_half_expiry date,second_half_student_id uuid,second_half_expiry date);
 create table library_fee_payments(id uuid,student_id uuid,payment_date date,amount_paid int,payment_mode text,valid_until date);
 create table library_attendance(student_id uuid,date date,status text);
 create table library_expenses(id int);create table library_cash_ledger(id int);
 create table library_complaints(id int);create view library_complaints_with_details as select * from library_complaints;
 create table library_registration_requests(status text,payment_verified bool default false,assigned_seat_no int,approved_student_id uuid,reviewed_by uuid,reviewed_at timestamp);
 create policy public_submit on library_registration_requests for insert to authenticated,anon with check(true);
 create policy legacy on library_attendance for all to public using(true);
 create function approve_library_registration_request(uuid,integer,uuid,numeric,numeric,text,text) returns void language sql security definer as $$ insert into library_cash_ledger values (1) $$;
 create table notifications(user_id uuid);create table user_push_tokens(user_id text);
 create table whatsapp_message_logs(id int);create table whatsapp_message_events(id int);
 grant all on all tables in schema public to authenticated;
 insert into library_students values ('${id(5)}','active',true,75),('${id(6)}','inactive',false,0);
 insert into library_seats values (12,'${id(5)}',current_date+30,null,null,null,null);
 insert into library_fee_payments values ('${id(7)}','${id(
      5
    )}',current_date,150,'cash',current_date+30);
 insert into library_attendance values ('${id(6)}',current_date,'present');
 insert into library_cash_ledger values (1);`);
    await exec(fs.readFileSync(__dirname + '/library-roles.sql', 'utf8'));
    await exec(
      `insert into sl_private.members values ('${id(1)}','${id(5)}'),('${id(2)}','${id(6)}')`
    );
    const as = async (n) =>
      exec(`reset role;set fixture.account='${id(n)}';set role authenticated`);
    const deny = (sql) => assert.rejects(exec(sql), { code: '42501' });
    await as(1);
    const summary = () => scalar('select library_self_summary()');
    const a = (await summary()).member;
    assert.equal(a.seat, 12);
    assert.equal(a.fees[0].amount_paid, 150);
    assert.equal(a.attendance.length, 0);
    for (const t of [
      'library_students',
      'library_cash_ledger',
      'library_fee_payments',
      'library_seats',
      'library_attendance',
    ])
      assert.equal(await scalar('select count(*) from ' + t), 0);
    await deny('select * from sl_private.members');
    await deny('insert into library_attendance default values');
    await deny("insert into library_registration_requests(status) values('approved')");
    await deny('select approve_library_registration_request(null,1,null,1,1,null,null)');
    await as(2);
    const b = (await summary()).member;
    assert.equal(b.active, false);
    assert.equal(b.fees.length, 0);
    assert.equal(b.attendance.length, 1);
    await as(4);
    assert.equal((await summary()).member, null);
    await as(3);
    assert.equal(await scalar('select count(*) from library_students'), 2);
    await exec(
      'update library_seats set seat_no=14; select approve_library_registration_request(null,1,null,1,1,null,null)'
    );
    await as(1);
    assert.equal((await summary()).member.seat, 14);
    await exec(
      "reset role; set role anon;insert into library_registration_requests(status) values('pending')"
    );
    await deny('select library_self_summary()');
    console.log(
      'PASS RLS, self-only membership, fees, attendance, ledger denial, staff and registration'
    );
  } finally {
    await db.close();
  }
}
test().catch((e) => {
  console.error(e.message, e.where);
  process.exitCode = 1;
});
