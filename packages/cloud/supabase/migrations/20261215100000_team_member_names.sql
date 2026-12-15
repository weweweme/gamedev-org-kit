-- Names to show in a team's member list. A member's own display name wins; otherwise the name
-- from their sign-in (GitHub user name). Email addresses are never shown to other members.
create function public.team_members_of(team uuid)
returns table (user_id uuid, role text, display_name text, joined_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id,
         m.role,
         coalesce(
           m.display_name,
           u.raw_user_meta_data ->> 'user_name',
           u.raw_user_meta_data ->> 'preferred_username',
           u.raw_user_meta_data ->> 'name'
         ),
         m.joined_at
  from public.team_members m
  join auth.users u on u.id = m.user_id
  where m.team_id = team and public.has_team_role(team, 'viewer')
  order by m.joined_at;
$$;

revoke all on function public.team_members_of(uuid) from public;
grant execute on function public.team_members_of(uuid) to authenticated;
