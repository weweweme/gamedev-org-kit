-- A tiny query that anyone may run, so a scheduled job can keep a free project from being
-- paused for inactivity (.github/workflows/keepalive.yml). It reveals nothing: only whether any
-- document exists at all.
create function public.keepalive()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.documents);
$$;

revoke all on function public.keepalive() from public;
grant execute on function public.keepalive() to anon, authenticated;
