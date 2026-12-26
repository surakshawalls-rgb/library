-- Review with an authorized read-only database session. No application rows.
begin read only;
select n.nspname, c.relname, c.relkind, c.relrowsecurity, c.reloptions,
       has_table_privilege('anon', c.oid, 'SELECT') as anonymous_read,
       has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE') as authenticated_write
from pg_class c join pg_namespace n on c.relnamespace = n.oid
where n.nspname in ('public','storage') and c.relkind in ('r','p','v','m')
order by 1,2;
select table_name, column_name, data_type, is_nullable
from information_schema.columns where table_schema = 'public'
order by table_name, ordinal_position;
select conrelid::regclass, conname, pg_get_constraintdef(oid)
from pg_constraint where connamespace = 'public'::regnamespace and contype in ('p','u','f');
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname in ('public','storage') order by 1,2,3;
select p.oid::regprocedure, p.prosecdef,
       exists(select from unnest(p.proconfig) s where s like 'search_path=%') as fixes_path,
       has_function_privilege('anon',p.oid,'execute') as anonymous_execute,
       has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute
from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1;
select tgrelid::regclass, tgname, tgfoid::regprocedure, tgenabled
from pg_trigger where not tgisinternal and tgrelid in
(select oid from pg_class where relnamespace = 'public'::regnamespace);
select id, public from storage.buckets where id = 'library-student-photos';
rollback;
