-- Use only on the same isolated copy immediately after testing the candidate.
begin;
set local lock_timeout = '3s';
do $$
declare item record;
begin
  for item in select statement from sl_access_snapshot.restore_grants loop
    execute item.statement;
  end loop;
end $$;
drop table sl_access_snapshot.restore_grants;
drop schema sl_access_snapshot;
commit;
