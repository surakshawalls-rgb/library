const { PGlite } = require('@electric-sql/pglite');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sql = name => fs.readFileSync(__dirname + '/' + name + '.sql', 'utf8');
async function check() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table library_students(id integer);
      create table library_registration_requests(id integer);
      alter table library_registration_requests enable row level security;
      create policy submit on library_registration_requests for insert to anon with check (id>0);
      create view library_complaints_with_details as select * from library_students;
      grant all on all tables in schema public to anon, authenticated;
      create function approve_pending_entry(integer) returns integer language sql security definer as 'select $1';
      grant execute on function approve_pending_entry(integer) to anon, authenticated, service_role;
    `);
    const grants = async () => (await db.query(`
      select relname,relacl::text from pg_class where relnamespace='public'::regnamespace
      union all select proname,proacl::text from pg_proc where pronamespace='public'::regnamespace
      order by 1`)).rows;
    const before = await grants();
    await db.exec(sql('restrict-anonymous'));
    await db.exec('set role anon');
    for (const statement of ['select * from library_students','insert into library_students values (1)',
      'select * from library_complaints_with_details','select approve_pending_entry(1)',
      'select * from library_registration_requests','insert into library_registration_requests values (-1)',
      'select * from sl_access_snapshot.restore_grants']) {
      await assert.rejects(db.exec(statement), { code: '42501' });
    }
    await db.exec('insert into library_registration_requests values (1); reset role; set role authenticated');
    await db.exec('insert into library_students values (2); select * from library_students; select approve_pending_entry(1); reset role');
    await db.exec(sql('rollback'));
    const normalize = entries => entries.map(e => [e.relname,e.relacl.split(/[{},]/).filter(Boolean).sort()]);
    assert.deepEqual(normalize(await grants()),normalize(before));
    await db.exec('alter table library_registration_requests disable row level security');
    await assert.rejects(db.exec(sql('restrict-anonymous')), /Registration requires/);
    await db.exec('rollback');
    assert.deepEqual(normalize(await grants()),normalize(before));
    console.log('PASS anonymous restrictions, registration, signed-in access, rollback and failed precondition');
  } finally { await db.close(); }
}
check().catch(error => {console.error(error.message, error.where);process.exitCode=1;});
