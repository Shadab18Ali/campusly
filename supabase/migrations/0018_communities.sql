-- College communities: department, course and club groups (and college-wide groups created by admins).
-- Students see and join communities at their own college. Community posts are visible to members only.
-- Admins manage roles; moderators remove posts and regular members; announcements notify members.

create table if not exists public.communities (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  kind text not null check (kind in ('college', 'department', 'course', 'club')),
  name text not null check (char_length(trim(name)) between 2 and 80),
  description text check (char_length(description) <= 500),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists communities_unique_name_idx on public.communities(college_id, kind, lower(name));

create table if not exists public.community_members (
  community_id uuid not null references public.communities(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'moderator', 'member')),
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id)
);
create index if not exists community_members_user_idx on public.community_members(user_id);

alter table public.posts add column if not exists community_id uuid references public.communities(id) on delete cascade;
alter table public.posts add column if not exists is_announcement boolean not null default false;
create index if not exists posts_community_idx on public.posts(community_id, created_at desc);

-- ---------- helpers ----------
create or replace function public.my_college_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select college_id from public.profiles where id = auth.uid(); $$;

create or replace function public.is_community_member(p_community uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.community_members where community_id = p_community and user_id = auth.uid()); $$;

create or replace function public.is_community_staff(p_community uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.community_members
       where community_id = p_community and user_id = auth.uid() and role in ('admin', 'moderator')); $$;

create or replace function public.community_visible(p_community uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select public.is_verified_student()
        and exists (select 1 from public.communities c where c.id = p_community and c.college_id = public.my_college_id()); $$;

create or replace function public.author_active(p_author uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles where id = p_author and is_verified = true and suspended_at is null); $$;

-- ---------- actions ----------
create or replace function public.create_community(p_kind text, p_name text, p_description text default null)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := auth.uid(); v_college uuid; v_id uuid;
begin
  if v_me is null or not public.is_verified_student() then raise exception 'Only verified students can create communities.'; end if;
  if p_kind not in ('department', 'course', 'club') then raise exception 'Choose department, course or club.'; end if;
  v_college := public.my_college_id();
  if v_college is null then raise exception 'Add your college to your profile first.'; end if;
  if (select count(*) from public.communities where created_by = v_me) >= 5 then raise exception 'You can create up to 5 communities.'; end if;
  insert into public.communities(college_id, kind, name, description, created_by)
  values (v_college, p_kind, trim(p_name), nullif(trim(coalesce(p_description, '')), ''), v_me) returning id into v_id;
  insert into public.community_members(community_id, user_id, role) values (v_id, v_me, 'admin');
  return v_id;
end;
$$;

create or replace function public.join_community(p_community uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.community_visible(p_community) then raise exception 'That community is not available to you.'; end if;
  insert into public.community_members(community_id, user_id) values (p_community, auth.uid()) on conflict do nothing;
end;
$$;

create or replace function public.leave_community(p_community uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_role text;
begin
  select role into v_role from public.community_members where community_id = p_community and user_id = auth.uid();
  if v_role is null then return; end if;
  if v_role = 'admin'
     and not exists (select 1 from public.community_members where community_id = p_community and role = 'admin' and user_id <> auth.uid())
     and exists (select 1 from public.community_members where community_id = p_community and user_id <> auth.uid()) then
    raise exception 'Make another member an admin before you leave.';
  end if;
  delete from public.community_members where community_id = p_community and user_id = auth.uid();
end;
$$;

create or replace function public.set_member_role(p_community uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_role not in ('admin', 'moderator', 'member') then raise exception 'Invalid role.'; end if;
  if not exists (select 1 from public.community_members where community_id = p_community and user_id = auth.uid() and role = 'admin') then
    raise exception 'Only community admins can change roles.';
  end if;
  if p_user = auth.uid() and p_role <> 'admin'
     and not exists (select 1 from public.community_members where community_id = p_community and role = 'admin' and user_id <> auth.uid()) then
    raise exception 'A community needs at least one admin.';
  end if;
  update public.community_members set role = p_role where community_id = p_community and user_id = p_user;
end;
$$;

create or replace function public.remove_community_member(p_community uuid, p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_mine text; v_theirs text;
begin
  select role into v_mine from public.community_members where community_id = p_community and user_id = auth.uid();
  select role into v_theirs from public.community_members where community_id = p_community and user_id = p_user;
  if v_mine is null or v_mine = 'member' then raise exception 'Only admins and moderators can remove members.'; end if;
  if p_user = auth.uid() then raise exception 'Use leave to remove yourself.'; end if;
  if v_theirs is null then return; end if;
  if v_theirs = 'admin' or (v_theirs = 'moderator' and v_mine <> 'admin') then raise exception 'You cannot remove this member.'; end if;
  delete from public.community_members where community_id = p_community and user_id = p_user;
end;
$$;

revoke all on function public.my_college_id(), public.is_community_member(uuid), public.is_community_staff(uuid),
  public.community_visible(uuid), public.author_active(uuid), public.create_community(text, text, text),
  public.join_community(uuid), public.leave_community(uuid), public.set_member_role(uuid, uuid, text),
  public.remove_community_member(uuid, uuid) from public, anon;
grant execute on function public.my_college_id(), public.is_community_member(uuid), public.is_community_staff(uuid),
  public.community_visible(uuid), public.author_active(uuid), public.create_community(text, text, text),
  public.join_community(uuid), public.leave_community(uuid), public.set_member_role(uuid, uuid, text),
  public.remove_community_member(uuid, uuid) to authenticated, service_role;

-- ---------- privileges and policies ----------
revoke all on public.communities, public.community_members from anon, authenticated;
grant select on public.communities, public.community_members to authenticated;
grant all on public.communities, public.community_members to service_role;
alter table public.communities enable row level security;
alter table public.community_members enable row level security;

drop policy if exists "Students see communities at their college" on public.communities;
create policy "Students see communities at their college" on public.communities for select to authenticated
using (public.is_verified_student() and college_id = public.my_college_id());
drop policy if exists "Students see community member lists" on public.community_members;
create policy "Students see community member lists" on public.community_members for select to authenticated
using (public.community_visible(community_id));

-- Posts: community posts are visible to members only; announcements need admin/moderator rights.
drop policy if exists "Verified students read posts from their college" on public.posts;
create policy "Students read posts they may see" on public.posts for select to authenticated
using (
  (community_id is null and public.can_view_author(user_id))
  or (community_id is not null and public.is_verified_student() and public.is_community_member(community_id)
      and public.author_active(user_id) and not public.is_blocked_either(auth.uid(), user_id))
);

drop policy if exists "Verified students create own posts" on public.posts;
create policy "Verified students create own posts" on public.posts for insert to authenticated
with check (
  user_id = auth.uid() and public.is_verified_student()
  and (community_id is null or public.is_community_member(community_id))
  and (is_announcement = false or (community_id is not null and public.is_community_staff(community_id)))
);

drop policy if exists "Authors delete own posts" on public.posts;
create policy "Authors and moderators delete posts" on public.posts for delete to authenticated
using (user_id = auth.uid() or (community_id is not null and public.is_community_staff(community_id)));

-- Announcements notify every other member.
create or replace function public.notify_announcement()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_member record;
begin
  if new.is_announcement and new.community_id is not null then
    for v_member in select user_id from public.community_members where community_id = new.community_id and user_id <> new.user_id loop
      perform public.create_notification(v_member.user_id, new.user_id, 'community_announcement', new.id, null, null, new.community_id);
    end loop;
  end if;
  return new;
end;
$$;
drop trigger if exists posts_notify_announcement on public.posts;
create trigger posts_notify_announcement after insert on public.posts
for each row execute function public.notify_announcement();
