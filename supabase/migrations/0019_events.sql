-- Campus events: students create events for their own college, RSVP, see attendee lists,
-- and get reminders (sent by a scheduled job) for events starting within 24 hours.

alter table public.campus_events
  add column if not exists description text check (char_length(description) <= 2000),
  add column if not exists image_path text,
  add column if not exists ends_at timestamptz,
  add column if not exists organizer_id uuid references public.profiles(id) on delete set null,
  add column if not exists community_id uuid references public.communities(id) on delete cascade;
create index if not exists campus_events_start_idx on public.campus_events(college_id, starts_at);

-- Notifications may now be system messages without an actor (event reminders).
alter table public.notifications alter column actor_id drop not null;
alter table public.notifications drop constraint if exists notifications_not_self;
alter table public.notifications add constraint notifications_not_self check (actor_id is null or actor_id <> recipient_id);

create table if not exists public.event_rsvps (
  event_id uuid not null references public.campus_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('going', 'interested')),
  created_at timestamptz not null default now(),
  reminded_at timestamptz,
  primary key (event_id, user_id)
);
create index if not exists event_rsvps_user_idx on public.event_rsvps(user_id);

-- Privileges
revoke all on public.campus_events, public.event_rsvps from anon, authenticated;
grant select, insert, delete on public.campus_events to authenticated;
grant update (title, description, image_path, starts_at, ends_at, venue) on public.campus_events to authenticated;
grant select, insert, delete on public.event_rsvps to authenticated;
grant update (status) on public.event_rsvps to authenticated;
grant all on public.campus_events, public.event_rsvps to service_role;
alter table public.event_rsvps enable row level security;

-- Events: visible at the student's college (policy from earlier migrations); organizers manage their own.
drop policy if exists "Students organise events at their college" on public.campus_events;
create policy "Students organise events at their college" on public.campus_events for insert to authenticated
with check (
  organizer_id = auth.uid() and public.is_verified_student()
  and college_id = public.my_college_id()
  and char_length(trim(title)) between 2 and 120
  and (community_id is null or public.is_community_staff(community_id))
);
drop policy if exists "Organizers update their events" on public.campus_events;
create policy "Organizers update their events" on public.campus_events for update to authenticated
using (organizer_id = auth.uid() or (community_id is not null and public.is_community_staff(community_id)))
with check (organizer_id = auth.uid() or (community_id is not null and public.is_community_staff(community_id)));
drop policy if exists "Organizers delete their events" on public.campus_events;
create policy "Organizers delete their events" on public.campus_events for delete to authenticated
using (organizer_id = auth.uid() or (community_id is not null and public.is_community_staff(community_id)));

-- RSVPs: anyone who can see the event can see who is going; each student manages their own.
drop policy if exists "See RSVPs for visible events" on public.event_rsvps;
create policy "See RSVPs for visible events" on public.event_rsvps for select to authenticated
using (exists (select 1 from public.campus_events e where e.id = event_id));
drop policy if exists "RSVP to visible events" on public.event_rsvps;
create policy "RSVP to visible events" on public.event_rsvps for insert to authenticated
with check (user_id = auth.uid() and public.is_verified_student()
            and exists (select 1 from public.campus_events e where e.id = event_id));
drop policy if exists "Change own RSVP" on public.event_rsvps;
create policy "Change own RSVP" on public.event_rsvps for update to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "Cancel own RSVP" on public.event_rsvps;
create policy "Cancel own RSVP" on public.event_rsvps for delete to authenticated
using (user_id = auth.uid());

-- Reminders: called by the scheduled job (service role only). Returns how many were sent.
create or replace function public.send_event_reminders()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_rsvp record; v_count integer := 0;
begin
  for v_rsvp in
    select r.event_id, r.user_id
    from public.event_rsvps r
    join public.campus_events e on e.id = r.event_id
    where r.status = 'going' and r.reminded_at is null
      and e.starts_at > now() and e.starts_at <= now() + interval '24 hours'
  loop
    perform public.create_notification(v_rsvp.user_id, null, 'event_reminder', null, null, null, null, v_rsvp.event_id);
    update public.event_rsvps set reminded_at = now() where event_id = v_rsvp.event_id and user_id = v_rsvp.user_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.send_event_reminders() from public, anon, authenticated;
grant execute on function public.send_event_reminders() to service_role;
