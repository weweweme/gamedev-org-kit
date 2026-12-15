-- gamedev-org-kit cloud: teams, members, invites, and shared documents (charts, processes, plans).
--
-- Everything lives in a team. Each user gets a personal team on sign-up, so "my documents" and
-- "our documents" work the same way. Row level security decides who may read and write:
--   viewer  reads the team's documents
--   editor  also writes them
--   owner   also manages members, invites, and the team itself
-- Writes go through save_document(), which checks the version a client last saw, so two people
-- editing the same document cannot silently overwrite each other.

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  personal boolean not null default false,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'editor', 'viewer')),
  display_name text,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index team_members_user on public.team_members (user_id);

create table public.team_invites (
  code text primary key default replace(gen_random_uuid()::text, '-', ''),
  team_id uuid not null references public.teams (id) on delete cascade,
  role text not null check (role in ('editor', 'viewer')),
  created_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days',
  max_uses int not null default 10 check (max_uses between 1 and 100),
  uses int not null default 0
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  kind text not null check (kind in ('org', 'process', 'plan')),
  slug text not null check (char_length(slug) between 1 and 120),
  content jsonb not null,
  version int not null default 1,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  unique (team_id, kind, slug)
);
create index documents_team on public.documents (team_id, updated_at desc);

-- Role check used by every policy. security definer so it can read team_members under RLS.
create function public.has_team_role(team uuid, at_least text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = team
      and m.user_id = auth.uid()
      and case at_least
        when 'viewer' then m.role in ('viewer', 'editor', 'owner')
        when 'editor' then m.role in ('editor', 'owner')
        else m.role = 'owner'
      end
  );
$$;

-- The creator of a team becomes its owner.
create function public.add_team_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.team_members (team_id, user_id, role) values (new.id, new.created_by, 'owner');
  return new;
end;
$$;
create trigger teams_add_owner after insert on public.teams
for each row execute function public.add_team_owner();

-- Every new user gets a personal team.
create function public.create_personal_team()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.teams (name, personal, created_by) values ('My workspace', true, new.id);
  return new;
end;
$$;
create trigger users_personal_team after insert on auth.users
for each row execute function public.create_personal_team();

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;
alter table public.documents enable row level security;

create policy "members see their teams" on public.teams
  for select to authenticated using (public.has_team_role(id, 'viewer'));
create policy "owners rename" on public.teams
  for update to authenticated using (public.has_team_role(id, 'owner'))
  with check (public.has_team_role(id, 'owner'));
create policy "owners delete shared teams" on public.teams
  for delete to authenticated using (public.has_team_role(id, 'owner') and not personal);

create policy "members see each other" on public.team_members
  for select to authenticated using (public.has_team_role(team_id, 'viewer'));
create policy "owners change roles" on public.team_members
  for update to authenticated using (public.has_team_role(team_id, 'owner'))
  with check (public.has_team_role(team_id, 'owner'));
create policy "owners remove members, anyone leaves" on public.team_members
  for delete to authenticated
  using (public.has_team_role(team_id, 'owner') or user_id = auth.uid());

create policy "owners see invites" on public.team_invites
  for select to authenticated using (public.has_team_role(team_id, 'owner'));
create policy "owners create invites" on public.team_invites
  for insert to authenticated
  with check (public.has_team_role(team_id, 'owner') and created_by = auth.uid());
create policy "owners revoke invites" on public.team_invites
  for delete to authenticated using (public.has_team_role(team_id, 'owner'));

create policy "members read documents" on public.documents
  for select to authenticated using (public.has_team_role(team_id, 'viewer'));
-- Writes only through save_document / delete_document below (no direct insert/update/delete).

-- A team always keeps at least one owner.
create function public.keep_an_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  team uuid := coalesce(old.team_id, new.team_id);
begin
  if exists (select 1 from public.teams where id = team)
     and not exists (select 1 from public.team_members where team_id = team and role = 'owner') then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
create constraint trigger team_members_keep_owner
after update or delete on public.team_members
deferrable initially deferred
for each row execute function public.keep_an_owner();

-- Saves a document. expected_version is the version the client last saw (null for a new one).
-- Returns the new version; raises 'conflict' when someone saved in between.
create function public.save_document(
  team uuid,
  doc_kind text,
  doc_slug text,
  doc_content jsonb,
  expected_version int
)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  current_version int;
begin
  if not public.has_team_role(team, 'editor') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select version into current_version from public.documents
  where team_id = team and kind = doc_kind and slug = doc_slug
  for update;
  if current_version is null then
    if expected_version is not null then
      raise exception 'conflict' using errcode = 'P0001';
    end if;
    insert into public.documents (team_id, kind, slug, content, updated_by)
    values (team, doc_kind, doc_slug, doc_content, auth.uid());
    return 1;
  end if;
  if expected_version is distinct from current_version then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  update public.documents
  set content = doc_content, version = current_version + 1, deleted = false,
      updated_at = now(), updated_by = auth.uid()
  where team_id = team and kind = doc_kind and slug = doc_slug;
  return current_version + 1;
end;
$$;

-- Deletes a document (kept as a tombstone so other devices see the deletion).
create function public.delete_document(team uuid, doc_kind text, doc_slug text, expected_version int)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  current_version int;
begin
  if not public.has_team_role(team, 'editor') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select version into current_version from public.documents
  where team_id = team and kind = doc_kind and slug = doc_slug
  for update;
  if current_version is null then
    return 0;
  end if;
  if expected_version is distinct from current_version then
    raise exception 'conflict' using errcode = 'P0001';
  end if;
  update public.documents
  set deleted = true, version = current_version + 1, updated_at = now(), updated_by = auth.uid()
  where team_id = team and kind = doc_kind and slug = doc_slug;
  return current_version + 1;
end;
$$;

-- Creates a shared team owned by the caller. Returns its id. (A function rather than a direct
-- insert, because the owner row is added by a trigger after the insert.)
create function public.create_team(team_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  team uuid;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  insert into public.teams (name, created_by) values (team_name, auth.uid()) returning id into team;
  return team;
end;
$$;

-- Joins a team with an invite code. Returns the team id.
create function public.accept_invite(invite_code text, name text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invite public.team_invites;
begin
  if auth.uid() is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into invite from public.team_invites where code = invite_code for update;
  if invite is null or invite.expires_at < now() or invite.uses >= invite.max_uses then
    raise exception 'invalid_invite' using errcode = 'P0001';
  end if;
  insert into public.team_members (team_id, user_id, role, display_name)
  values (invite.team_id, auth.uid(), invite.role, name)
  on conflict (team_id, user_id) do nothing;
  update public.team_invites set uses = uses + 1 where code = invite_code;
  return invite.team_id;
end;
$$;

revoke all on function public.save_document(uuid, text, text, jsonb, int) from public;
revoke all on function public.delete_document(uuid, text, text, int) from public;
revoke all on function public.accept_invite(text, text) from public;
revoke all on function public.create_team(text) from public;
grant execute on function public.create_team(text) to authenticated;
grant execute on function public.save_document(uuid, text, text, jsonb, int) to authenticated;
grant execute on function public.delete_document(uuid, text, text, int) to authenticated;
grant execute on function public.accept_invite(text, text) to authenticated;
grant execute on function public.has_team_role(uuid, text) to authenticated;

grant select, update, delete on public.teams to authenticated;
grant select, update, delete on public.team_members to authenticated;
grant select, insert, delete on public.team_invites to authenticated;
grant select on public.documents to authenticated;

-- Live updates for open documents (Supabase Realtime).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.documents;
  end if;
end;
$$;
