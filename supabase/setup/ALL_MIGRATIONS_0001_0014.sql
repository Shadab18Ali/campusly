-- ===== 0001_campusly_phase1.sql =====
create extension if not exists pgcrypto;
create table if not exists public.colleges (id uuid primary key default gen_random_uuid(), name text not null, city text, state text, latitude double precision, longitude double precision, verification_radius_m integer not null default 200 check (verification_radius_m between 50 and 2000), location_required boolean not null default false, created_at timestamptz not null default now());
create table if not exists public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text not null, college_id uuid references public.colleges(id) on delete set null, department text, course text, graduation_year integer check (graduation_year between 2020 and 2045), bio text check (char_length(bio)<=280), avatar_path text, is_verified boolean not null default false, role text not null default 'student' check (role in ('student','admin')), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.student_verifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles(id) on delete cascade, document_path text not null, document_type text not null check (document_type in ('college_id','fee_receipt','other')), status text not null default 'pending' check (status in ('pending','approved','rejected','resubmission_required')), reviewer_id uuid references public.profiles(id), review_reason text, submitted_at timestamptz not null default now(), reviewed_at timestamptz);
create index if not exists student_verifications_user_idx on public.student_verifications(user_id,submitted_at desc);
create index if not exists student_verifications_status_idx on public.student_verifications(status);
alter table public.colleges enable row level security; alter table public.profiles enable row level security; alter table public.student_verifications enable row level security;
create policy "Authenticated users can read colleges" on public.colleges for select to authenticated using(true);
create policy "Authenticated users can read basic profiles" on public.profiles for select to authenticated using(true);
create policy "Students create their own profile" on public.profiles for insert to authenticated with check(auth.uid()=id and role='student' and is_verified=false);
create policy "Students read own verification status" on public.student_verifications for select to authenticated using(auth.uid()=user_id);
create policy "Students submit own verification" on public.student_verifications for insert to authenticated with check(auth.uid()=user_id and status='pending' and reviewer_id is null and reviewed_at is null);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('student-verification','student-verification',false,5242880,array['image/jpeg','image/png','application/pdf']) on conflict(id) do nothing;
create policy "Students upload documents to own folder" on storage.objects for insert to authenticated with check(bucket_id='student-verification' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Students read own documents" on storage.objects for select to authenticated using(bucket_id='student-verification' and (storage.foldername(name))[1]=auth.uid()::text);
-- Before production: add trusted server-side admin authorization, profile bootstrap, column-level privilege hardening, audit logs and policy tests. Never expose service-role credentials.
-- ===== 0002_profile_bootstrap.sql =====
create or replace function public.handle_new_campusly_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_college_id uuid;
  v_college_name text;
begin
  v_college_name := nullif(trim(new.raw_user_meta_data ->> 'college_name'), '');
  if v_college_name is not null then
    select id into v_college_id from public.colleges where lower(name) = lower(v_college_name) limit 1;
    if v_college_id is null then
      insert into public.colleges(name) values (v_college_name) returning id into v_college_id;
    end if;
  end if;
  insert into public.profiles(id, full_name, college_id, department, course, graduation_year, role, is_verified)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Campusly student'),
    v_college_id,
    nullif(trim(new.raw_user_meta_data ->> 'department'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'course'), ''),
    case when (new.raw_user_meta_data ->> 'graduation_year') ~ '^20[0-9]{2}$' then (new.raw_user_meta_data ->> 'graduation_year')::integer else null end,
    'student',
    false
  ) on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_campusly on auth.users;
create trigger on_auth_user_created_campusly
after insert on auth.users
for each row execute function public.handle_new_campusly_user();

-- This trigger is SECURITY DEFINER so students cannot choose privileged profile fields.
-- Keep the function owned by a trusted database role and review it before production.
-- ===== 0003_profile_edit_permissions.sql =====
-- Allow students to edit only their public profile fields.
-- Privileged fields (role, is_verified, id) remain server-controlled.
revoke update on public.profiles from authenticated;
grant update (full_name, department, course, graduation_year, bio) on public.profiles to authenticated;

drop policy if exists "Students update their own profile" on public.profiles;
create policy "Students update their own profile"
on public.profiles for update to authenticated
using (auth.uid() = id)
with check (auth.uid() = id and role = 'student');

create or replace function public.set_profile_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at before update on public.profiles
for each row execute function public.set_profile_updated_at();

drop policy if exists "Students submit own verification" on public.student_verifications;
create policy "Students submit own verification"
on public.student_verifications for insert to authenticated
with check (
  auth.uid() = user_id
  and status = 'pending'
  and reviewer_id is null
  and reviewed_at is null
  and split_part(document_path, '/', 1) = auth.uid()::text
);

-- ===== 0004_campus_social.sql =====
-- Campusly social foundation: posts, stories, reactions, comments, bookmarks and campus notices.
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '' check (char_length(content) <= 2200),
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint posts_content_or_image check (char_length(trim(content)) > 0 or image_path is not null)
);
create index if not exists posts_created_idx on public.posts(created_at desc);
create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check(char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments(post_id,created_at);
create table if not exists public.saved_posts (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  image_path text not null,
  caption text check(char_length(caption)<=120),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists stories_expiry_idx on public.stories(expires_at desc);
create table if not exists public.campus_events (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id) on delete cascade,
  title text not null,
  starts_at timestamptz not null,
  venue text,
  created_at timestamptz not null default now()
);
create table if not exists public.clubs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id) on delete cascade,
  name text not null,
  description text,
  created_at timestamptz not null default now()
);
alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;
alter table public.saved_posts enable row level security;
alter table public.stories enable row level security;
alter table public.campus_events enable row level security;
alter table public.clubs enable row level security;

drop policy if exists "Verified students read campus posts" on public.posts;
create policy "Verified students read campus posts" on public.posts for select to authenticated
using (exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Verified students create own posts" on public.posts;
create policy "Verified students create own posts" on public.posts for insert to authenticated
with check(user_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Authors update own posts" on public.posts;
create policy "Authors update own posts" on public.posts for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists "Authors delete own posts" on public.posts;
create policy "Authors delete own posts" on public.posts for delete to authenticated using(user_id=auth.uid());

drop policy if exists "Verified students read likes" on public.post_likes;
create policy "Verified students read likes" on public.post_likes for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Verified students like" on public.post_likes;
create policy "Verified students like" on public.post_likes for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Students unlike own likes" on public.post_likes;
create policy "Students unlike own likes" on public.post_likes for delete to authenticated using(user_id=auth.uid());

drop policy if exists "Verified students read comments" on public.post_comments;
create policy "Verified students read comments" on public.post_comments for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Verified students comment" on public.post_comments;
create policy "Verified students comment" on public.post_comments for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Students delete own comments" on public.post_comments;
create policy "Students delete own comments" on public.post_comments for delete to authenticated using(user_id=auth.uid());

drop policy if exists "Students read own saved posts" on public.saved_posts;
create policy "Students read own saved posts" on public.saved_posts for select to authenticated using(user_id=auth.uid());
drop policy if exists "Students save posts" on public.saved_posts;
create policy "Students save posts" on public.saved_posts for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Students unsave posts" on public.saved_posts;
create policy "Students unsave posts" on public.saved_posts for delete to authenticated using(user_id=auth.uid());

drop policy if exists "Verified students read active stories" on public.stories;
create policy "Verified students read active stories" on public.stories for select to authenticated using(expires_at>now() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Verified students create own stories" on public.stories;
create policy "Verified students create own stories" on public.stories for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Students delete own stories" on public.stories;
create policy "Students delete own stories" on public.stories for delete to authenticated using(user_id=auth.uid());

drop policy if exists "Verified students read campus events" on public.campus_events;
create policy "Verified students read campus events" on public.campus_events for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true and (college_id is null or college_id=p.college_id)));
drop policy if exists "Verified students read clubs" on public.clubs;
create policy "Verified students read clubs" on public.clubs for select to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true and (college_id is null or college_id=p.college_id)));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('campus-media','campus-media',false,8388608,array['image/jpeg','image/png','image/webp'])
on conflict(id) do nothing;
drop policy if exists "Verified students upload campus media" on storage.objects;
create policy "Verified students upload campus media" on storage.objects for insert to authenticated
with check(bucket_id='campus-media' and (storage.foldername(name))[1]=auth.uid()::text and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Verified students read campus media" on storage.objects;
create policy "Verified students read campus media" on storage.objects for select to authenticated
using(bucket_id='campus-media' and exists(select 1 from public.profiles p where p.id=auth.uid() and p.is_verified=true));
drop policy if exists "Students delete own campus media" on storage.objects;
create policy "Students delete own campus media" on storage.objects for delete to authenticated
using(bucket_id='campus-media' and (storage.foldername(name))[1]=auth.uid()::text);

-- ===== 0005_admin_verification_review.sql =====
-- Secure admin review audit trail. Admin identity is checked by the Next.js server
-- against ADMIN_EMAILS; the service-role key is never sent to the browser.
create table if not exists public.student_verification_audit (
  id uuid primary key default gen_random_uuid(),
  verification_id uuid not null references public.student_verifications(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  previous_status text not null,
  new_status text not null check (new_status in ('approved','rejected')),
  reason text,
  created_at timestamptz not null default now()
);

alter table public.student_verification_audit enable row level security;
revoke all on public.student_verification_audit from anon, authenticated;
grant all on public.student_verification_audit to service_role;

create or replace function public.admin_review_student_verification(
  p_verification_id uuid,
  p_reviewer_id uuid,
  p_status text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_previous_status text;
begin
  if p_status not in ('approved', 'rejected') then
    raise exception 'Invalid review status';
  end if;
  if p_status = 'rejected' and nullif(trim(p_reason), '') is null then
    raise exception 'A rejection reason is required';
  end if;

  if not exists (select 1 from public.profiles where id = p_reviewer_id) then
    raise exception 'Admin profile is missing. Create the admin account profile before reviewing.';
  end if;

  select user_id, status
    into v_user_id, v_previous_status
    from public.student_verifications
    where id = p_verification_id
    for update;

  if v_user_id is null then
    raise exception 'Verification request not found';
  end if;
  if v_previous_status <> 'pending' then
    raise exception 'This request has already been reviewed';
  end if;

  update public.student_verifications
    set status = p_status,
        reviewer_id = p_reviewer_id,
        review_reason = nullif(trim(p_reason), ''),
        reviewed_at = now()
    where id = p_verification_id;

  update public.profiles
    set is_verified = (p_status = 'approved'),
        updated_at = now()
    where id = v_user_id;

  insert into public.student_verification_audit
    (verification_id, student_id, reviewer_id, previous_status, new_status, reason)
  values
    (p_verification_id, v_user_id, p_reviewer_id, v_previous_status, p_status, nullif(trim(p_reason), ''));
end;
$$;

revoke all on function public.admin_review_student_verification(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_review_student_verification(uuid, uuid, text, text) to service_role;

-- ===== 0006_profile_visibility_hardening.sql =====
-- Profile visibility: previously every signed-in user (including unverified accounts) could read
-- every profile row. Now a user can always read their own profile, and only verified students
-- can read other verified students' profiles.

create or replace function public.is_verified_student()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_verified = true
  );
$$;

revoke all on function public.is_verified_student() from public, anon;
grant execute on function public.is_verified_student() to authenticated, service_role;

drop policy if exists "Authenticated users can read basic profiles" on public.profiles;
create policy "Users read own profile or verified students' profiles"
on public.profiles for select to authenticated
using (
  auth.uid() = id
  or (is_verified = true and public.is_verified_student())
);

-- ===== 0007_college_scoped_visibility.sql =====
-- Campus scoping: verified students see posts, likes, comments and stories only from
-- verified students at their own college. Own content stays visible to its author.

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
      and (
        (author.id = viewer.id)
        or (author.is_verified = true
            and viewer.college_id is not null
            and author.college_id = viewer.college_id)
      )
  );
$$;
revoke all on function public.can_view_author(uuid) from public, anon;
grant execute on function public.can_view_author(uuid) to authenticated, service_role;

drop policy if exists "Verified students read campus posts" on public.posts;
create policy "Verified students read posts from their college" on public.posts for select to authenticated
using (public.can_view_author(user_id));

drop policy if exists "Verified students read likes" on public.post_likes;
create policy "Verified students read likes on visible posts" on public.post_likes for select to authenticated
using (exists (select 1 from public.posts po where po.id = post_id));
drop policy if exists "Verified students like" on public.post_likes;
create policy "Verified students like visible posts" on public.post_likes for insert to authenticated
with check (user_id = auth.uid() and exists (select 1 from public.posts po where po.id = post_id));

drop policy if exists "Verified students read comments" on public.post_comments;
create policy "Verified students read comments on visible posts" on public.post_comments for select to authenticated
using (exists (select 1 from public.posts po where po.id = post_id));
drop policy if exists "Verified students comment" on public.post_comments;
create policy "Verified students comment on visible posts" on public.post_comments for insert to authenticated
with check (user_id = auth.uid() and exists (select 1 from public.posts po where po.id = post_id));

drop policy if exists "Verified students read active stories" on public.stories;
create policy "Verified students read campus stories" on public.stories for select to authenticated
using (expires_at > now() and public.can_view_author(user_id));

-- ===== 0008_least_privilege_grants.sql =====
-- Least-privilege table grants. Supabase's default grants give anon and authenticated
-- TRUNCATE/REFERENCES/TRIGGER on every public table, and the social tables were missing the
-- SELECT/INSERT/UPDATE/DELETE grants their RLS policies need. This migration makes the grants
-- explicit. RLS policies still decide which rows are visible or writable.

-- 1. Remove everything, then grant back only what the app uses.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from anon;

-- Anonymous visitors have no table access in Campusly.
-- Signed-in users get only the table privileges below; RLS limits the rows.
grant select on public.colleges to authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, department, course, graduation_year, bio)
  on public.profiles to authenticated;

grant select, insert on public.student_verifications to authenticated;

grant select, insert, update, delete on public.posts to authenticated;
grant select, insert, delete on public.post_likes to authenticated;
grant select, insert, delete on public.post_comments to authenticated;
grant select, insert, delete on public.saved_posts to authenticated;
grant select, insert, delete on public.stories to authenticated;
grant select on public.campus_events to authenticated;
grant select on public.clubs to authenticated;
-- student_verification_audit: intentionally no grant. Admin access goes through the review function.

-- 2. Trigger functions and the admin function must not be callable directly by app roles.
revoke all on function public.handle_new_campusly_user() from public, anon, authenticated;
revoke all on function public.set_profile_updated_at() from public, anon, authenticated;

-- 3. Campus events and clubs: fix the policy that compared p.college_id with itself.
drop policy if exists "Verified students read campus events" on public.campus_events;
create policy "Verified students read campus events" on public.campus_events for select to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.is_verified = true
    and (campus_events.college_id is null or campus_events.college_id = p.college_id)
));

drop policy if exists "Verified students read clubs" on public.clubs;
create policy "Verified students read clubs" on public.clubs for select to authenticated
using (exists (
  select 1 from public.profiles p
  where p.id = auth.uid() and p.is_verified = true
    and (clubs.college_id is null or clubs.college_id = p.college_id)
));

-- ===== 0009_block_self_review.sql =====
-- An administrator must not review their own verification request.
-- Re-creates the review function with an added check. Grants on the function are kept.

create or replace function public.admin_review_student_verification(
  p_verification_id uuid,
  p_reviewer_id uuid,
  p_status text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_previous_status text;
begin
  if p_status not in ('approved', 'rejected') then
    raise exception 'Invalid review status';
  end if;
  if p_status = 'rejected' and nullif(trim(p_reason), '') is null then
    raise exception 'A rejection reason is required';
  end if;

  if not exists (select 1 from public.profiles where id = p_reviewer_id) then
    raise exception 'Admin profile is missing. Create the admin account profile before reviewing.';
  end if;

  select user_id, status
    into v_user_id, v_previous_status
    from public.student_verifications
    where id = p_verification_id
    for update;

  if v_user_id is null then
    raise exception 'Verification request not found';
  end if;
  if v_user_id = p_reviewer_id then
    raise exception 'Administrators cannot review their own verification request';
  end if;
  if v_previous_status <> 'pending' then
    raise exception 'This request has already been reviewed';
  end if;

  update public.student_verifications
    set status = p_status,
        reviewer_id = p_reviewer_id,
        review_reason = nullif(trim(p_reason), ''),
        reviewed_at = now()
    where id = p_verification_id;

  update public.profiles
    set is_verified = (p_status = 'approved'),
        updated_at = now()
    where id = v_user_id;

  insert into public.student_verification_audit
    (verification_id, student_id, reviewer_id, previous_status, new_status, reason)
  values
    (p_verification_id, v_user_id, p_reviewer_id, v_previous_status, p_status, nullif(trim(p_reason), ''));
end;
$$;

-- ===== 0010_service_role_grants.sql =====
-- The server uses the service_role key for the admin API and for the verification review.
-- Some Supabase projects do not grant table access to service_role by default, which made the
-- admin list fail with "permission denied" (SQLSTATE 42501). This restores that access.
-- Row-level security does not apply to service_role; these grants only let the server work.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;

-- ===== 0011_comment_replies.sql =====
-- Comment replies: a comment may reply to another comment on the same post.
-- Deleting a parent comment deletes its replies.

alter table public.post_comments
  add column if not exists parent_id uuid references public.post_comments(id) on delete cascade;

create index if not exists post_comments_parent_idx on public.post_comments(parent_id);

-- Looks up the post of a comment without applying row-level security to the lookup.
-- (A policy that queries its own table would recurse.)
create or replace function public.comment_post_id(p_comment_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select post_id from public.post_comments where id = p_comment_id;
$$;
revoke all on function public.comment_post_id(uuid) from public, anon;
grant execute on function public.comment_post_id(uuid) to authenticated, service_role;

drop policy if exists "Verified students comment on visible posts" on public.post_comments;
create policy "Verified students comment on visible posts" on public.post_comments for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (select 1 from public.posts po where po.id = post_id)
  and (parent_id is null or public.comment_post_id(parent_id) = post_id)
);

-- ===== 0012_friends_and_blocking.sql =====
-- Friends and blocking.
-- Friend requests are pending until the addressee accepts. Declining or cancelling deletes the row.
-- Blocking hides each user's content from the other, prevents new requests, and removes any friendship.

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint friendships_not_self check (requester_id <> addressee_id)
);
-- One row per pair of users, in either direction.
create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_addressee_idx on public.friendships(addressee_id, status);

create table if not exists public.user_blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks(blocked_id);

-- True when either user has blocked the other. Security definer so policies can use it safely.
create or replace function public.is_blocked_either(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_blocks
    where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;
revoke all on function public.is_blocked_either(uuid, uuid) from public, anon;
grant execute on function public.is_blocked_either(uuid, uuid) to authenticated, service_role;

-- Blocking removes any existing friendship between the two users.
create or replace function public.remove_friendship_on_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.friendships
  where (requester_id = new.blocker_id and addressee_id = new.blocked_id)
     or (requester_id = new.blocked_id and addressee_id = new.blocker_id);
  return new;
end;
$$;
drop trigger if exists user_blocks_remove_friendship on public.user_blocks;
create trigger user_blocks_remove_friendship after insert on public.user_blocks
for each row execute function public.remove_friendship_on_block();

-- Table privileges. New tables get Supabase's default grants, so set them explicitly.
revoke all on public.friendships from anon, authenticated;
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, update, delete on public.friendships to authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
grant all on public.friendships, public.user_blocks to service_role;

alter table public.friendships enable row level security;
alter table public.user_blocks enable row level security;

drop policy if exists "Members read their friendships" on public.friendships;
create policy "Members read their friendships" on public.friendships for select to authenticated
using (auth.uid() in (requester_id, addressee_id) and public.is_verified_student());

drop policy if exists "Verified students send requests" on public.friendships;
create policy "Verified students send requests" on public.friendships for insert to authenticated
with check (
  requester_id = auth.uid()
  and status = 'pending'
  and responded_at is null
  and public.is_verified_student()
  and not public.is_blocked_either(requester_id, addressee_id)
  and exists (select 1 from public.profiles p where p.id = addressee_id and p.is_verified = true)
);

drop policy if exists "Addressee accepts requests" on public.friendships;
create policy "Addressee accepts requests" on public.friendships for update to authenticated
using (addressee_id = auth.uid() and status = 'pending')
with check (addressee_id = auth.uid() and status = 'accepted' and responded_at is not null);

drop policy if exists "Members remove friendships" on public.friendships;
create policy "Members remove friendships" on public.friendships for delete to authenticated
using (auth.uid() in (requester_id, addressee_id));

drop policy if exists "Users read own blocks" on public.user_blocks;
create policy "Users read own blocks" on public.user_blocks for select to authenticated
using (blocker_id = auth.uid());

drop policy if exists "Users block others" on public.user_blocks;
create policy "Users block others" on public.user_blocks for insert to authenticated
with check (blocker_id = auth.uid());

drop policy if exists "Users unblock" on public.user_blocks;
create policy "Users unblock" on public.user_blocks for delete to authenticated
using (blocker_id = auth.uid());

-- Blocked users' posts are hidden in both directions (extends the college rule from migration 0007).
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
      and not public.is_blocked_either(viewer.id, author.id)
      and (
        (author.id = viewer.id)
        or (author.is_verified = true
            and viewer.college_id is not null
            and author.college_id = viewer.college_id)
      )
  );
$$;

-- ===== 0013_notifications.sql =====
-- Notifications for friend requests, friend acceptances, likes, comments and replies.
-- Rows are created by database triggers only. Recipients can read their own and mark them read.
-- No notification is created when the actor is the recipient, or when either user has blocked the other.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('friend_request', 'friend_accepted', 'post_like', 'post_comment', 'comment_reply')),
  post_id uuid references public.posts(id) on delete cascade,
  comment_id uuid references public.post_comments(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_not_self check (actor_id <> recipient_id)
);
create index if not exists notifications_recipient_idx on public.notifications(recipient_id, created_at desc);

-- Creates one notification unless the actor is the recipient or a block exists.
create or replace function public.create_notification(
  p_recipient uuid, p_actor uuid, p_kind text, p_post uuid, p_comment uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient is null or p_recipient = p_actor then return; end if;
  if public.is_blocked_either(p_recipient, p_actor) then return; end if;
  insert into public.notifications(recipient_id, actor_id, kind, post_id, comment_id)
  values (p_recipient, p_actor, p_kind, p_post, p_comment);
end;
$$;

create or replace function public.notify_friendship()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    perform public.create_notification(new.addressee_id, new.requester_id, 'friend_request', null, null);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    perform public.create_notification(new.requester_id, new.addressee_id, 'friend_accepted', null, null);
  end if;
  return new;
end;
$$;
drop trigger if exists friendships_notify on public.friendships;
create trigger friendships_notify after insert or update on public.friendships
for each row execute function public.notify_friendship();

create or replace function public.notify_post_like()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_author uuid;
begin
  select user_id into v_author from public.posts where id = new.post_id;
  perform public.create_notification(v_author, new.user_id, 'post_like', new.post_id, null);
  return new;
end;
$$;
drop trigger if exists post_likes_notify on public.post_likes;
create trigger post_likes_notify after insert on public.post_likes
for each row execute function public.notify_post_like();

create or replace function public.notify_comment()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_author uuid; v_parent_author uuid;
begin
  if new.parent_id is null then
    select user_id into v_author from public.posts where id = new.post_id;
    perform public.create_notification(v_author, new.user_id, 'post_comment', new.post_id, new.id);
  else
    select user_id into v_parent_author from public.post_comments where id = new.parent_id;
    perform public.create_notification(v_parent_author, new.user_id, 'comment_reply', new.post_id, new.id);
  end if;
  return new;
end;
$$;
drop trigger if exists post_comments_notify on public.post_comments;
create trigger post_comments_notify after insert on public.post_comments
for each row execute function public.notify_comment();

-- Privileges and row-level security
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;

drop policy if exists "Recipients read own notifications" on public.notifications;
create policy "Recipients read own notifications" on public.notifications for select to authenticated
using (recipient_id = auth.uid());

drop policy if exists "Recipients mark own notifications read" on public.notifications;
create policy "Recipients mark own notifications read" on public.notifications for update to authenticated
using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- ===== 0014_friends_see_posts.sql =====
-- Friends can see each other's posts, stories and reactions, even at different colleges.
-- Blocking still overrides this (checked in can_view_author). Non-friends keep the same-college rule.

create or replace function public.are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = p_a and f.addressee_id = p_b) or (f.requester_id = p_b and f.addressee_id = p_a))
  );
$$;
revoke all on function public.are_friends(uuid, uuid) from public, anon;
grant execute on function public.are_friends(uuid, uuid) to authenticated, service_role;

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
      and not public.is_blocked_either(viewer.id, author.id)
      and (
        (author.id = viewer.id)
        or (author.is_verified = true
            and viewer.college_id is not null
            and author.college_id = viewer.college_id)
        or (author.is_verified = true
            and public.are_friends(viewer.id, author.id))
      )
  );
$$;

