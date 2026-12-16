-- Slack and Discord messages speak like the app: polite "~요" sentences.

create or replace function public.alert_line(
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
    when kind = 'tasks-late' then
      case
        when lang = 'en' then phase || ': ' || days || ' work item'
          || case when days = 1 then ' is' else 's are' end || ' past due.'
        else phase || ': 기한이 지난 할 일이 ' || days || '개 있어요.'
      end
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
        when kind = 'overdue' then '계획 종료일이 ' || days || '일 지났어요.'
        when days = 0 then '오늘이 계획 종료일이에요.'
        else '계획 종료까지 ' || days || '일 남았어요.'
      end || case when open_tasks > 0 then ' 남은 할 일이 ' || open_tasks || '개예요.' else '' end
  end;
$$;

create or replace function public.weekly_message(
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
      else '진행을 추적 중인 계획이 아직 없어요. 계획에 진행 상황을 적으면 여기에 나와요.'
    end;
  end if;
  if app_url is not null then
    msg := msg || E'\n\n' || case when en then 'Open: ' else '열기: ' end || app_url;
  end if;
  return msg;
end;
$$;

revoke all on function public.weekly_message(uuid, text, text, date, text) from public, anon, authenticated;
