-- Read-only links to one team document that anyone can open without signing in, always showing the
-- latest saved version. What a link shows is trimmed here, on the server: without include_costs a
-- plan loses its money fields and actual spending; without include_people org charts lose the
-- names of the people in each position. Editors make and remove links; removing one ends it.
create table public.share_links (
  token text primary key
    default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('org', 'process', 'plan')),
  slug text not null,
  include_costs boolean not null default false,
  include_people boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index share_links_doc on public.share_links (team_id, kind, slug);

alter table public.share_links enable row level security;
create policy "members see their team's links" on public.share_links
  for select to authenticated using (public.has_team_role(team_id, 'viewer'));
create policy "editors make links" on public.share_links
  for insert to authenticated
  with check (public.has_team_role(team_id, 'editor') and created_by = auth.uid());
create policy "editors remove links" on public.share_links
  for delete to authenticated using (public.has_team_role(team_id, 'editor'));
grant select, insert, delete on public.share_links to authenticated;

-- An org chart without the people in its positions, at every depth.
create function public.strip_people(nodes jsonb)
returns jsonb
language sql
immutable
as $$
  select coalesce(jsonb_agg(
    case when node ? 'children'
      then (node - 'people') || jsonb_build_object('children', public.strip_people(node -> 'children'))
      else node - 'people'
    end
    order by position), '[]'::jsonb)
  from jsonb_array_elements(nodes) with ordinality as item(node, position);
$$;

create function public.strip_org_people(org jsonb)
returns jsonb
language sql
immutable
as $$
  select case when org ? 'nodes'
    then org || jsonb_build_object('nodes', public.strip_people(org -> 'nodes'))
    else org end;
$$;

-- A plan without money: rates, contracts, fixed costs, funding and actual spending.
create function public.strip_plan_costs(plan jsonb)
returns jsonb
language sql
immutable
as $$
  select case
    when jsonb_array_length(coalesce(plan #> '{progress,phases}', '[]'::jsonb)) > 0
      then (plan - array['roleRates', 'nodeRates', 'contracts', 'fixedCosts', 'funding', 'progress'])
        || jsonb_build_object('progress', jsonb_build_object('phases', plan #> '{progress,phases}'))
    else plan - array['roleRates', 'nodeRates', 'contracts', 'fixedCosts', 'funding', 'progress']
  end;
$$;

-- What a link shows: { kind, updatedAt, doc, org?, process? } (a plan brings the team's own org
-- chart and process it uses), or null when the link or the document is gone.
create function public.shared_document(share_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  link public.share_links;
  doc public.documents;
  content jsonb;
  result jsonb;
  extra public.documents;
begin
  select * into link from public.share_links where token = share_token;
  if link.token is null then
    return null;
  end if;
  select * into doc from public.documents
  where team_id = link.team_id and kind = link.kind and slug = link.slug and not deleted;
  if doc.team_id is null then
    return null;
  end if;

  content := doc.content;
  if link.kind = 'plan' and not link.include_costs then
    content := public.strip_plan_costs(content);
  elsif link.kind = 'org' and not link.include_people then
    content := public.strip_org_people(content);
  end if;
  result := jsonb_build_object('kind', link.kind, 'updatedAt', doc.updated_at, 'doc', content);

  if link.kind = 'plan' then
    select * into extra from public.documents
    where team_id = link.team_id and kind = 'org' and slug = doc.content ->> 'org' and not deleted;
    if extra.team_id is not null then
      result := result || jsonb_build_object('org',
        case when link.include_people then extra.content else public.strip_org_people(extra.content) end);
    end if;
    extra := null;
    select * into extra from public.documents
    where team_id = link.team_id and kind = 'process' and slug = doc.content ->> 'process' and not deleted;
    if extra.team_id is not null then
      result := result || jsonb_build_object('process', extra.content);
    end if;
  end if;
  return result;
end;
$$;

revoke all on function public.shared_document(text) from public;
grant execute on function public.shared_document(text) to anon, authenticated;
