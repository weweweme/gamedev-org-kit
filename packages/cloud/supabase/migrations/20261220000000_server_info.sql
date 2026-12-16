-- For the app's server check: which migrations have run, and whether the Slack and Discord job
-- is set up and how its last run went. Signed-in users only; nothing here belongs to a team.
create function public.server_info()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  migrations text[];
  has_net boolean := exists (select 1 from pg_extension where extname = 'pg_net');
  has_cron boolean := exists (select 1 from pg_extension where extname = 'pg_cron');
  job boolean := false;
  last_run jsonb;
begin
  begin
    execute 'select array_agg(version order by version) from supabase_migrations.schema_migrations'
      into migrations;
  exception when others then
    migrations := null; -- not a Supabase project (the tests)
  end;
  if has_cron then
    execute $q$select exists (select 1 from cron.job where jobname = 'send-webhooks')$q$ into job;
    execute $q$
      select jsonb_build_object('status', d.status, 'at', d.start_time)
      from cron.job_run_details d
      join cron.job j on j.jobid = d.jobid
      where j.jobname = 'send-webhooks'
      order by d.start_time desc
      limit 1
    $q$ into last_run;
  end if;
  return jsonb_build_object(
    'migrations', to_jsonb(migrations),
    'pg_net', has_net,
    'pg_cron', has_cron,
    'webhook_job', job,
    'last_run', last_run
  );
end;
$$;

revoke all on function public.server_info() from public, anon;
grant execute on function public.server_info() to authenticated;
