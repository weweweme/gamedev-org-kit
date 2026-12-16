-- Slack and Discord: a team's weekly summary and its new alerts, sent by the server every week and
-- every morning, whether or not anyone opens the app.
--
-- The planner runs in the browser, so the server does not work out plans itself. Whenever the app
-- syncs a tracked plan to a team it uploads the plan's digest (core planDigest): each phase's names,
-- planned dates, real finish and work item counts. digest_phases() turns that into statuses for a
-- given day, the way core comparePlanProgress does, and the messages are written from those.

create table public.plan_digests (
  team_id uuid not null references public.teams (id) on delete cascade,
  slug text not null check (char_length(slug) between 1 and 120),
  digest jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (team_id, slug)
);

alter table public.plan_digests enable row level security;
create policy "members read digests" on public.plan_digests
  for select to authenticated using (public.has_team_role(team_id, 'viewer'));
create policy "editors write digests" on public.plan_digests
  for insert to authenticated with check (public.has_team_role(team_id, 'editor'));
create policy "editors update digests" on public.plan_digests
  for update to authenticated
  using (public.has_team_role(team_id, 'editor'))
  with check (public.has_team_role(team_id, 'editor'));
create policy "editors remove digests" on public.plan_digests
  for delete to authenticated using (public.has_team_role(team_id, 'editor'));

-- A webhook address lets whoever has it post to the channel, so only a team's owners see it.
create table public.team_webhooks (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('slack', 'discord')),
  url text not null check (
    (kind = 'slack' and url ~ '^https://hooks\.slack\.com/services/[A-Za-z0-9/_-]+$')
    or (kind = 'discord' and url ~ '^https://(discord|discordapp)\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+$')
  ),
  lang text not null default 'ko' check (lang in ('ko', 'en')),
  -- Monday 9:00 for the summary and 9:00 every day for alerts, in this time zone.
  time_zone text not null default 'Asia/Seoul' check (now() at time zone time_zone is not null),
  weekly boolean not null default true,
  alerts boolean not null default true,
  -- Where "open the app" points.
  app_url text check (app_url ~ '^https?://[^\s]+$'),
  last_weekly date,
  last_request bigint,
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index team_webhooks_team on public.team_webhooks (team_id);

alter table public.team_webhooks enable row level security;
create policy "owners see webhooks" on public.team_webhooks
  for select to authenticated using (public.has_team_role(team_id, 'owner'));
create policy "owners add webhooks" on public.team_webhooks
  for insert to authenticated
  with check (public.has_team_role(team_id, 'owner') and created_by = auth.uid());
create policy "owners change webhooks" on public.team_webhooks
  for update to authenticated
  using (public.has_team_role(team_id, 'owner'))
  with check (public.has_team_role(team_id, 'owner'));
create policy "owners remove webhooks" on public.team_webhooks
  for delete to authenticated using (public.has_team_role(team_id, 'owner'));

-- Alerts already sent to a webhook, so each goes out once.
create table public.webhook_sent (
  webhook_id uuid not null references public.team_webhooks (id) on delete cascade,
  key text not null,
  sent_on date not null,
  primary key (webhook_id, key)
);
alter table public.webhook_sent enable row level security;

-- Each phase of a digest as it stands on a day: done, overdue, in-progress, upcoming or no-time.
-- Phases run one after another unless the digest says concurrent: while one is unfinished, the
-- ones after it have not started, whatever their planned dates say.
create function public.digest_phases(digest jsonb, today date)
returns table (
  ord int,
  id text,
  name_ko text,
  name_en text,
  start_date date,
  end_date date,
  done date,
  status text,
  tasks_total int,
  tasks_done int
)
language plpgsql
immutable
as $$
declare
  phase jsonb;
  i int := 0;
  waiting boolean := false;
  concurrent boolean := coalesce((digest ->> 'concurrent')::boolean, false);
begin
  for phase in select value from jsonb_array_elements(coalesce(digest -> 'phases', '[]'::jsonb)) loop
    i := i + 1;
    ord := i;
    id := phase ->> 'id';
    name_ko := phase -> 'name' ->> 'ko';
    name_en := phase -> 'name' ->> 'en';
    start_date := (phase ->> 'start')::date;
    end_date := (phase ->> 'end')::date;
    done := (phase ->> 'done')::date;
    tasks_total := coalesce((phase -> 'tasks' ->> 'total')::int, 0);
    tasks_done := coalesce((phase -> 'tasks' ->> 'done')::int, 0);
    status := case
      when end_date is null then 'no-time'
      when done is not null then 'done'
      when today > end_date then 'overdue'
      when today >= start_date then 'in-progress'
      else 'upcoming'
    end;
    if not concurrent and status in ('in-progress', 'overdue') then
      if waiting then status := 'upcoming'; else waiting := true; end if;
    end if;
    return next;
  end loop;
end;
$$;

-- The team's alerts on a day, as core planAlerts writes them (without spending, which needs costs):
-- a phase past its planned end, and one ending within a week. key names an alert so it goes once.
create function public.digest_alerts(team uuid, today date)
returns table (
  key text,
  slug text,
  plan_ko text,
  plan_en text,
  kind text,
  phase_ko text,
  phase_en text,
  days int,
  open_tasks int
)
language sql
stable
security definer
set search_path = public
as $$
  select
    case when p.status = 'overdue' then 'overdue' else 'phase-ending' end
      || ':' || d.slug || ':' || p.id || ':' || p.end_date,
    d.slug,
    d.digest -> 'name' ->> 'ko',
    d.digest -> 'name' ->> 'en',
    case when p.status = 'overdue' then 'overdue' else 'phase-ending' end,
    p.name_ko,
    p.name_en,
    case when p.status = 'overdue' then today - p.end_date else p.end_date - today end,
    p.tasks_total - p.tasks_done
  from public.plan_digests d
  join public.documents doc
    on doc.team_id = d.team_id and doc.kind = 'plan' and doc.slug = d.slug and not doc.deleted
  cross join lateral public.digest_phases(d.digest, today) p
  where d.team_id = team
    and (p.status = 'overdue' or (p.status = 'in-progress' and p.end_date - today <= 7))
  order by d.digest -> 'name' ->> 'ko', d.slug, p.ord;
$$;

-- One alert as a line of text.
create function public.alert_line(
  lang text,
  kind text,
  phase text,
  days int,
  open_tasks int
)
returns text
language sql
immutable
as $$
  select case
    when lang = 'en' then
      phase || ': ' || case
        when kind = 'overdue' then days || ' day' || case when days = 1 then '' else 's' end
          || ' past the planned end.'
        when days = 0 then 'today is the planned end.'
        else 'ends in ' || days || ' day' || case when days = 1 then '' else 's' end || '.'
      end || case
        when open_tasks > 0 then ' ' || open_tasks || ' work item'
          || case when open_tasks = 1 then '' else 's' end || ' left.'
        else ''
      end
    else
      phase || ': ' || case
        when kind = 'overdue' then '계획 종료일이 ' || days || '일 지났다.'
        when days = 0 then '오늘이 계획 종료일이다.'
        else '계획 종료까지 ' || days || '일 남았다.'
      end || case when open_tasks > 0 then ' 남은 할 일 ' || open_tasks || '개.' else '' end
  end;
$$;

-- The weekly summary of a team's tracked plans, in Slack or Discord markdown.
create function public.weekly_message(
  team uuid,
  kind text,
  lang text,
  today date,
  app_url text
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  en boolean := lang = 'en';
  b text := case when kind = 'discord' then '**' else '*' end;
  week_from date := date_trunc('week', today)::date; -- Monday
  week_to date := week_from + 6;
  msg text;
  d record;
  p record;
  a record;
  next_phase record;
  finished text;
  plans int := 0;
begin
  msg := b || case when en then 'Weekly summary' else '주간 요약' end || b || ' '
    || to_char(week_from, 'MM.DD') || ' – ' || to_char(week_to, 'MM.DD');

  for d in
    select pd.slug, pd.digest
    from public.plan_digests pd
    join public.documents doc
      on doc.team_id = pd.team_id and doc.kind = 'plan' and doc.slug = pd.slug and not doc.deleted
    where pd.team_id = team
    order by pd.digest -> 'name' ->> 'ko', pd.slug
  loop
    plans := plans + 1;
    msg := msg || E'\n\n' || b
      || coalesce(d.digest -> 'name' ->> (case when en then 'en' else 'ko' end), d.slug) || b;

    for p in
      select * from public.digest_phases(d.digest, today) x where x.status in ('in-progress', 'overdue')
    loop
      msg := msg || E'\n• ' || case when en then 'Now: ' else '지금: ' end
        || case when en then p.name_en else p.name_ko end || ' — '
        || case
          when p.end_date >= today then
            case when en then (p.end_date - today) || ' days to the planned end'
            else '계획 종료까지 ' || (p.end_date - today) || '일' end
          else
            case when en then (today - p.end_date) || ' days past the planned end'
            else '계획 종료일에서 ' || (today - p.end_date) || '일 지남' end
        end
        || case
          when p.tasks_total > 0 then
            ' · ' || case when en then 'work ' else '할 일 ' end || p.tasks_done || '/' || p.tasks_total
          else ''
        end;
    end loop;

    select * into next_phase
    from public.digest_phases(d.digest, today) x
    where x.status <> 'done' and x.end_date >= today
    order by x.end_date
    limit 1;
    if found then
      msg := msg || E'\n• ' || case when en then 'Next deadline: ' else '다음 마감: ' end
        || case when en then next_phase.name_en else next_phase.name_ko end
        || ' (' || next_phase.end_date || ')';
    end if;

    select string_agg(case when en then x.name_en else x.name_ko end, ', ' order by x.ord)
      into finished
    from public.digest_phases(d.digest, today) x
    where x.done between week_from and week_to;
    if finished is not null then
      msg := msg || E'\n• ' || case when en then 'Finished this week: ' else '이번 주 끝낸 단계: ' end
        || finished;
    end if;

    for a in select * from public.digest_alerts(team, today) x where x.slug = d.slug loop
      msg := msg || E'\n• ⚠ ' || public.alert_line(
        lang, a.kind, case when en then a.phase_en else a.phase_ko end, a.days, a.open_tasks
      );
    end loop;
  end loop;

  if plans = 0 then
    msg := msg || E'\n\n' || case
      when en then 'No tracked plans yet. Plans show up here once they record progress.'
      else '진행을 추적 중인 계획이 아직 없다. 계획에 진행 상황을 적으면 여기에 나온다.'
    end;
  end if;
  if app_url is not null then
    msg := msg || E'\n\n' || case when en then 'Open: ' else '열기: ' end || app_url;
  end if;
  return msg;
end;
$$;

-- New alerts only, or null when there are none. keys: alerts already sent.
create function public.alerts_message(
  team uuid,
  kind text,
  lang text,
  today date,
  sent text[]
)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  en boolean := lang = 'en';
  b text := case when kind = 'discord' then '**' else '*' end;
  msg text := '';
  a record;
  last_plan text;
begin
  for a in select * from public.digest_alerts(team, today) x where not x.key = any (sent) loop
    if last_plan is distinct from a.slug then
      msg := msg || case when msg = '' then '' else E'\n' end
        || b || coalesce(case when en then a.plan_en else a.plan_ko end, a.slug) || b;
      last_plan := a.slug;
    end if;
    msg := msg || E'\n• ⚠ ' || public.alert_line(
      lang, a.kind, case when en then a.phase_en else a.phase_ko end, a.days, a.open_tasks
    );
  end loop;
  return nullif(msg, '');
end;
$$;

-- Posts a message to a webhook through pg_net (asynchronously) and returns the request id.
-- Kept apart so the tests can stand in for it.
create function public.post_webhook(kind text, url text, message text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  request bigint;
begin
  execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    into request
    using
      url,
      case
        when kind = 'discord' then jsonb_build_object('content', left(message, 2000))
        else jsonb_build_object('text', message)
      end,
      '{"Content-Type": "application/json"}'::jsonb;
  return request;
end;
$$;

-- Run every hour by pg_cron. At 9:00 in each webhook's time zone: the weekly summary on Mondays,
-- and on every day the alerts that have not been sent yet.
create function public.send_due_webhooks(at timestamptz default now())
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  w record;
  local timestamp;
  today date;
  message text;
  sent text[];
  posted int := 0;
begin
  for w in select * from public.team_webhooks loop
    local := at at time zone w.time_zone;
    today := local::date;
    continue when extract(hour from local) <> 9;
    message := null;
    if w.weekly and extract(isodow from local) = 1 and w.last_weekly is distinct from today then
      message := public.weekly_message(w.team_id, w.kind, w.lang, today, w.app_url);
      update public.team_webhooks set last_weekly = today where id = w.id;
    elsif w.alerts then
      select coalesce(array_agg(s.key), '{}') into sent
      from public.webhook_sent s where s.webhook_id = w.id;
      message := public.alerts_message(w.team_id, w.kind, w.lang, today, sent);
    end if;
    if message is not null then
      update public.team_webhooks
        set last_request = public.post_webhook(w.kind, w.url, message), last_sent_at = at
        where id = w.id;
      posted := posted + 1;
      -- The summary lists today's alerts too, so they count as sent either way.
      if w.alerts then
        insert into public.webhook_sent (webhook_id, key, sent_on)
        select w.id, x.key, today from public.digest_alerts(w.team_id, today) x
        on conflict do nothing;
      end if;
    end if;
  end loop;
  -- Keys of alerts that stopped long ago (a key names the planned end, so it can come back
  -- only if the plan moves back): forget them.
  delete from public.webhook_sent where sent_on < (at at time zone 'UTC')::date - 120;
  return posted;
end;
$$;

-- "Send a test": this week's summary, now. Owners only.
create function public.send_test_webhook(webhook uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  w public.team_webhooks;
  request bigint;
begin
  select * into w from public.team_webhooks where id = webhook;
  if not found or not public.has_team_role(w.team_id, 'owner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  request := public.post_webhook(
    w.kind,
    w.url,
    public.weekly_message(
      w.team_id, w.kind, w.lang, (now() at time zone w.time_zone)::date, w.app_url
    )
  );
  update public.team_webhooks set last_request = request, last_sent_at = now() where id = w.id;
  return request;
end;
$$;

-- How the last post went: the HTTP status, or pg_net's error. Null while it is still on its way.
create function public.webhook_result(webhook uuid)
returns table (status_code int, error text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  w public.team_webhooks;
begin
  select * into w from public.team_webhooks where id = webhook;
  if not found or not public.has_team_role(w.team_id, 'owner') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if w.last_request is null then return; end if;
  return query execute
    'select status_code, error_msg from net._http_response where id = $1'
    using w.last_request;
end;
$$;

revoke all on function public.digest_alerts(uuid, date) from public, anon, authenticated;
revoke all on function public.weekly_message(uuid, text, text, date, text) from public, anon, authenticated;
revoke all on function public.alerts_message(uuid, text, text, date, text[]) from public, anon, authenticated;
revoke all on function public.post_webhook(text, text, text) from public, anon, authenticated;
revoke all on function public.send_due_webhooks(timestamptz) from public, anon, authenticated;
revoke all on function public.send_test_webhook(uuid) from public, anon;
revoke all on function public.webhook_result(uuid) from public, anon;
grant execute on function public.send_test_webhook(uuid) to authenticated;
grant execute on function public.webhook_result(uuid) to authenticated;
grant select, insert, update, delete on public.plan_digests to authenticated;
grant select, insert, update, delete on public.team_webhooks to authenticated;
revoke all on public.webhook_sent from anon, authenticated;

-- pg_net sends, pg_cron runs the hourly job. Both come with Supabase; a plain Postgres (the tests)
-- has neither, so this is skipped there.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_net with schema extensions;
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('send-webhooks', '5 * * * *', 'select public.send_due_webhooks()');
  end if;
end;
$$;
