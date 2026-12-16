-- Work items can have their own due date. A digest phase lists the due dates of the items not
-- done yet (core planDigest); one past its date makes a "tasks-late" alert for that phase, sent
-- again only when more items run late.

drop function public.digest_phases(jsonb, date);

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
  tasks_done int,
  tasks_late int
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
    select count(*) into tasks_late
    from jsonb_array_elements_text(coalesce(phase -> 'tasks' -> 'due', '[]'::jsonb)) as d (value)
    where d.value::date < today;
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

create or replace function public.digest_alerts(team uuid, today date)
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
  select a.kind || ':' || d.slug || ':' || p.id || ':' || a.tag,
    d.slug,
    d.digest -> 'name' ->> 'ko',
    d.digest -> 'name' ->> 'en',
    a.kind,
    p.name_ko,
    p.name_en,
    a.days,
    a.open_tasks
  from public.plan_digests d
  join public.documents doc
    on doc.team_id = d.team_id and doc.kind = 'plan' and doc.slug = d.slug and not doc.deleted
  cross join lateral public.digest_phases(d.digest, today) p
  cross join lateral (
    select 'overdue' as kind, today - p.end_date as days, p.tasks_total - p.tasks_done as open_tasks,
      p.end_date::text as tag, 1 as rank
    where p.status = 'overdue'
    union all
    select 'phase-ending', p.end_date - today, p.tasks_total - p.tasks_done, p.end_date::text, 1
    where p.status = 'in-progress' and p.end_date - today <= 7
    union all
    -- days holds how many items are late; the key changes when more of them are.
    select 'tasks-late', p.tasks_late, 0, p.tasks_late::text, 2
    where p.tasks_late > 0 and p.status <> 'done'
  ) a
  where d.team_id = team
  order by d.digest -> 'name' ->> 'ko', d.slug, p.ord, a.rank;
$$;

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
        else phase || ': 기한이 지난 할 일 ' || days || '개.'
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
        when kind = 'overdue' then '계획 종료일이 ' || days || '일 지났다.'
        when days = 0 then '오늘이 계획 종료일이다.'
        else '계획 종료까지 ' || days || '일 남았다.'
      end || case when open_tasks > 0 then ' 남은 할 일 ' || open_tasks || '개.' else '' end
  end;
$$;

revoke all on function public.digest_alerts(uuid, date) from public, anon, authenticated;
