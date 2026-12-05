-- Events (organizer, description, RSVP, account-level saves), club membership, and profile photos.

-- 1. Profile photos: students may set avatar_path, but only to a file inside their own folder.
grant update (avatar_path) on public.profiles to authenticated;
alter table public.profiles drop constraint if exists profiles_avatar_path_own_folder;
alter table public.profiles add constraint profiles_avatar_path_own_folder
  check (avatar_path is null or split_part(avatar_path, '/', 1) = id::text);

-- 2. Event details. Events and clubs are written by admins through the server (service_role).
alter table public.campus_events add column if not exists organizer text check (organizer is null or char_length(organizer) <= 100);
alter table public.campus_events add column if not exists description text check (description is null or char_length(description) <= 500);

-- 3. Saved events (replaces the device-only save) and RSVPs.
create table if not exists public.saved_events (
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_id uuid not null references public.campus_events(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
create table if not exists public.event_rsvps (
  event_id uuid not null references public.campus_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('going', 'interested')),
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create table if not exists public.club_members (
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

revoke all on public.saved_events, public.event_rsvps, public.club_members from anon, authenticated;
grant select, insert, delete on public.saved_events to authenticated;
grant select, insert, delete on public.club_members to authenticated;
grant select, insert, delete on public.event_rsvps to authenticated;
grant update (status) on public.event_rsvps to authenticated;
grant all on public.saved_events, public.event_rsvps, public.club_members to service_role;
alter table public.saved_events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.club_members enable row level security;

drop policy if exists "Students read own saved events" on public.saved_events;
create policy "Students read own saved events" on public.saved_events for select to authenticated using (user_id = auth.uid());
drop policy if exists "Students save visible events" on public.saved_events;
create policy "Students save visible events" on public.saved_events for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student() and exists (select 1 from public.campus_events e where e.id = event_id));
drop policy if exists "Students unsave events" on public.saved_events;
create policy "Students unsave events" on public.saved_events for delete to authenticated using (user_id = auth.uid());

drop policy if exists "Students read RSVPs on visible events" on public.event_rsvps;
create policy "Students read RSVPs on visible events" on public.event_rsvps for select to authenticated
using (public.is_verified_student() and exists (select 1 from public.campus_events e where e.id = event_id));
drop policy if exists "Students RSVP to visible events" on public.event_rsvps;
create policy "Students RSVP to visible events" on public.event_rsvps for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student() and exists (select 1 from public.campus_events e where e.id = event_id));
drop policy if exists "Students change own RSVP" on public.event_rsvps;
create policy "Students change own RSVP" on public.event_rsvps for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Students remove own RSVP" on public.event_rsvps;
create policy "Students remove own RSVP" on public.event_rsvps for delete to authenticated using (user_id = auth.uid());

drop policy if exists "Students read members of visible clubs" on public.club_members;
create policy "Students read members of visible clubs" on public.club_members for select to authenticated
using (public.is_verified_student() and exists (select 1 from public.clubs c where c.id = club_id));
drop policy if exists "Students join visible clubs" on public.club_members;
create policy "Students join visible clubs" on public.club_members for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student() and exists (select 1 from public.clubs c where c.id = club_id));
drop policy if exists "Students leave clubs" on public.club_members;
create policy "Students leave clubs" on public.club_members for delete to authenticated using (user_id = auth.uid());
