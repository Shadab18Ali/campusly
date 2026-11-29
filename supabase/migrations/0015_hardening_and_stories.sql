-- Hardening: spam limits, media access that follows post visibility, one pending verification per
-- student, safer post edits, video stories and story reactions.

-- 0. Future tables created by this role should be usable by the server role (service_role).
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- 1. A student can have only one pending verification request. Older duplicates are closed first.
update public.student_verifications sv
set status = 'rejected', review_reason = 'Superseded by a newer submission', reviewed_at = now()
where status = 'pending'
  and exists (
    select 1 from public.student_verifications newer
    where newer.user_id = sv.user_id and newer.status = 'pending' and newer.submitted_at > sv.submitted_at
  );
create unique index if not exists student_verifications_one_pending_idx
  on public.student_verifications(user_id) where status = 'pending';

-- 2. Posts: authors may edit only the text. Track edits.
revoke update on public.posts from authenticated;
grant update (content) on public.posts to authenticated;

create or replace function public.touch_post_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists posts_touch_updated_at on public.posts;
create trigger posts_touch_updated_at before update on public.posts
for each row execute function public.touch_post_updated_at();

-- 3. Spam limits (per student, rolling windows).
create or replace function public.limit_rate()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_count integer;
begin
  if tg_table_name = 'posts' then
    select count(*) into v_count from public.posts where user_id = new.user_id and created_at > now() - interval '1 hour';
    if v_count >= 30 then raise exception 'You are posting too quickly. Please wait a while and try again.'; end if;
  elsif tg_table_name = 'post_comments' then
    select count(*) into v_count from public.post_comments where user_id = new.user_id and created_at > now() - interval '1 hour';
    if v_count >= 120 then raise exception 'You are commenting too quickly. Please wait a while and try again.'; end if;
  elsif tg_table_name = 'friendships' then
    select count(*) into v_count from public.friendships where requester_id = new.requester_id and created_at > now() - interval '1 hour';
    if v_count >= 40 then raise exception 'You are sending too many friend requests. Please try again later.'; end if;
  elsif tg_table_name = 'stories' then
    select count(*) into v_count from public.stories where user_id = new.user_id and created_at > now() - interval '1 day';
    if v_count >= 30 then raise exception 'You have reached the daily story limit.'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists posts_limit_rate on public.posts;
create trigger posts_limit_rate before insert on public.posts for each row execute function public.limit_rate();
drop trigger if exists comments_limit_rate on public.post_comments;
create trigger comments_limit_rate before insert on public.post_comments for each row execute function public.limit_rate();
drop trigger if exists friendships_limit_rate on public.friendships;
create trigger friendships_limit_rate before insert on public.friendships for each row execute function public.limit_rate();
drop trigger if exists stories_limit_rate on public.stories;
create trigger stories_limit_rate before insert on public.stories for each row execute function public.limit_rate();

-- 4. Media: photos and videos follow the same visibility rules as the content (college, friends, blocks).
create or replace function public.can_view_media_owner(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_owner text := split_part(p_path, '/', 1);
begin
  if v_owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.can_view_author(v_owner::uuid);
end;
$$;
revoke all on function public.can_view_media_owner(text) from public, anon;
grant execute on function public.can_view_media_owner(text) to authenticated, service_role;

drop policy if exists "Verified students read campus media" on storage.objects;
drop policy if exists "Students read media they may see" on storage.objects;
create policy "Students read media they may see" on storage.objects for select to authenticated
using (bucket_id = 'campus-media' and public.can_view_media_owner(name));

-- 5. Video stories (up to 25 MB) and story reactions.
update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'],
    file_size_limit = 26214400
where id = 'campus-media';

alter table public.stories add column if not exists media_type text not null default 'image'
  check (media_type in ('image', 'video'));

create table if not exists public.story_reactions (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (emoji in ('❤️', '😂', '🔥', '👏', '😮')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
revoke all on public.story_reactions from anon, authenticated;
grant select, insert, delete on public.story_reactions to authenticated;
grant all on public.story_reactions to service_role;
alter table public.story_reactions enable row level security;

drop policy if exists "Read reactions on visible stories" on public.story_reactions;
create policy "Read reactions on visible stories" on public.story_reactions for select to authenticated
using (exists (select 1 from public.stories s where s.id = story_id));
drop policy if exists "React to visible stories" on public.story_reactions;
create policy "React to visible stories" on public.story_reactions for insert to authenticated
with check (user_id = auth.uid() and exists (select 1 from public.stories s where s.id = story_id));
drop policy if exists "Remove own reaction" on public.story_reactions;
create policy "Remove own reaction" on public.story_reactions for delete to authenticated
using (user_id = auth.uid());
