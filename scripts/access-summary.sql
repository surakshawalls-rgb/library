-- Return aggregate counts only. Any nonzero result needs review before student signup.
with relations as (
  select oid, relkind, relrowsecurity from pg_class
  where relnamespace = 'public'::regnamespace and relkind in ('r','p','v','m')
)
select
  count(*) filter (where relkind in ('r','p') and not relrowsecurity
    and has_table_privilege('anon',oid,'SELECT')) as anonymous_read_without_rls,
  count(*) filter (where relkind in ('r','p') and not relrowsecurity
    and has_table_privilege('anon',oid,'INSERT,UPDATE,DELETE')) as anonymous_write_without_rls,
  count(*) filter (where relkind in ('r','p') and not relrowsecurity
    and has_table_privilege('authenticated',oid,'SELECT')) as signed_in_read_without_rls,
  count(*) filter (where relkind in ('v','m')
    and has_table_privilege('anon',oid,'SELECT')) as anonymous_views,
  (select count(*) from pg_proc where pronamespace='public'::regnamespace
    and prosecdef and has_function_privilege('anon',oid,'EXECUTE')) as anonymous_definers,
  (select count(*) from storage.buckets where id='library-student-photos' and public) as public_photo_buckets
from relations;
