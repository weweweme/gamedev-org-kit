-- Earlier versions of each document, so a team can see who changed what and bring a version back.
-- Written only by a trigger on documents. Saves by the same person to the same document within
-- 10 minutes are folded into one entry (the app saves a few seconds after each edit), and each
-- document keeps its 50 newest entries.
create table public.document_history (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null,
  slug text not null,
  version int not null,
  content jsonb not null,
  deleted boolean not null,
  changed_at timestamptz not null,
  changed_by uuid references auth.users (id) on delete set null
);
create index document_history_team on public.document_history (team_id, changed_at desc);
create index document_history_doc on public.document_history (team_id, kind, slug, changed_at desc);

alter table public.document_history enable row level security;
create policy "members read their team's history" on public.document_history
  for select to authenticated using (public.has_team_role(team_id, 'viewer'));
grant select on public.document_history to authenticated;

create function public.record_document_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  latest public.document_history;
begin
  select * into latest from public.document_history
  where team_id = new.team_id and kind = new.kind and slug = new.slug
  order by changed_at desc, id desc
  limit 1;

  if latest.id is not null
     and latest.changed_by is not distinct from new.updated_by
     and latest.deleted = new.deleted
     and new.updated_at - latest.changed_at < interval '10 minutes' then
    update public.document_history
    set version = new.version, content = new.content, changed_at = new.updated_at
    where id = latest.id;
  else
    insert into public.document_history
      (team_id, kind, slug, version, content, deleted, changed_at, changed_by)
    values
      (new.team_id, new.kind, new.slug, new.version, new.content, new.deleted, new.updated_at,
       new.updated_by);
    delete from public.document_history
    where id in (
      select id from public.document_history
      where team_id = new.team_id and kind = new.kind and slug = new.slug
      order by changed_at desc, id desc
      offset 50
    );
  end if;
  return new;
end;
$$;

create trigger documents_history
after insert or update on public.documents
for each row execute function public.record_document_history();
