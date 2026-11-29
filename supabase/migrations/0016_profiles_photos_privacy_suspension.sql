-- Profile photos, cover photos, account privacy and suspension.
--  * Private accounts show their posts, stories and media only to friends.
--  * A suspended account loses all verified-student access; their content is hidden from others.
--  * Suspension details are never readable by students.

alter table public.profiles
  add column if not exists cover_path text,
  add column if not exists is_private boolean not null default false,
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_reason text;

-- Students may edit these fields only. Suspension and verification stay server-controlled.
revoke update on public.profiles from authenticated;
grant update (full_name, department, course, graduation_year, bio, avatar_path, cover_path, is_private)
  on public.profiles to authenticated;

-- Hide suspension columns from students: grant select on every other column.
revoke select on public.profiles from authenticated;
grant select (id, full_name, college_id, department, course, graduation_year, bio, avatar_path, cover_path,
              is_verified, is_private, role, created_at, updated_at)
  on public.profiles to authenticated;

-- Verified-student checks now also require the account not to be suspended.
create or replace function public.is_verified_student()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_verified = true and p.suspended_at is null
  );
$$;

create or replace function public.am_i_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select suspended_at is not null from public.profiles where id = auth.uid()), false);
$$;
revoke all on function public.am_i_suspended() from public, anon;
grant execute on function public.am_i_suspended() to authenticated, service_role;

-- Who can see an author's content: themselves, their friends, or (for public accounts) their college.
create or replace function public.can_view_author(p_author uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles viewer
    join public.profiles author on author.id = p_author
    where viewer.id = auth.uid()
      and viewer.is_verified = true
      and viewer.suspended_at is null
      and not public.is_blocked_either(viewer.id, author.id)
      and (
        author.id = viewer.id
        or (author.is_verified = true and author.suspended_at is null and public.are_friends(viewer.id, author.id))
        or (author.is_verified = true and author.suspended_at is null and author.is_private = false
            and viewer.college_id is not null and author.college_id = viewer.college_id)
      )
  );
$$;

-- Profile pictures live in their own private bucket, readable by verified students.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-media', 'profile-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Verified students read profile media" on storage.objects;
create policy "Verified students read profile media" on storage.objects for select to authenticated
using (bucket_id = 'profile-media' and public.is_verified_student());

drop policy if exists "Students upload own profile media" on storage.objects;
create policy "Students upload own profile media" on storage.objects for insert to authenticated
with check (bucket_id = 'profile-media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_verified_student());

drop policy if exists "Students delete own profile media" on storage.objects;
create policy "Students delete own profile media" on storage.objects for delete to authenticated
using (bucket_id = 'profile-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- Older write rules checked "is verified" directly and ignored suspension. Use the suspension-aware helper.
drop policy if exists "Verified students create own posts" on public.posts;
create policy "Verified students create own posts" on public.posts for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student());

drop policy if exists "Students save posts" on public.saved_posts;
create policy "Students save posts" on public.saved_posts for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student());

drop policy if exists "Verified students create own stories" on public.stories;
create policy "Verified students create own stories" on public.stories for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student());

drop policy if exists "Verified students upload campus media" on storage.objects;
create policy "Verified students upload campus media" on storage.objects for insert to authenticated
with check (bucket_id = 'campus-media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_verified_student());

drop policy if exists "Verified students read campus events" on public.campus_events;
create policy "Verified students read campus events" on public.campus_events for select to authenticated
using (public.is_verified_student() and exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and (campus_events.college_id is null or campus_events.college_id = p.college_id)
));

drop policy if exists "Verified students read clubs" on public.clubs;
create policy "Verified students read clubs" on public.clubs for select to authenticated
using (public.is_verified_student() and exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and (clubs.college_id is null or clubs.college_id = p.college_id)
));
