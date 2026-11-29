-- Private messaging: one-to-one and group conversations, image attachments, read receipts,
-- unread counts and message notifications. Only conversation members can read messages.

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  title text check (char_length(title) between 1 and 80),
  created_by uuid not null references public.profiles(id) on delete cascade,
  direct_key text unique,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  constraint conversations_group_title check (kind = 'direct' or title is not null)
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  joined_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text check (char_length(body) <= 2000),
  image_path text,
  created_at timestamptz not null default now(),
  constraint messages_has_content check (nullif(trim(coalesce(body, '')), '') is not null or image_path is not null)
);
create index if not exists messages_conversation_idx on public.messages(conversation_id, created_at desc);

-- ---------- helpers (security definer so policies do not recurse) ----------
create or replace function public.is_conversation_member(p_conversation uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.conversation_members m where m.conversation_id = p_conversation and m.user_id = auth.uid());
$$;

create or replace function public.can_message_conversation(p_conversation uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_verified_student()
    and public.is_conversation_member(p_conversation)
    and not exists (
      select 1
      from public.conversations c
      join public.conversation_members m on m.conversation_id = c.id and m.user_id <> auth.uid()
      where c.id = p_conversation and c.kind = 'direct' and public.is_blocked_either(auth.uid(), m.user_id)
    );
$$;

-- Same college, or already friends.
create or replace function public.can_connect(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.are_friends(p_a, p_b) or exists (
    select 1 from public.profiles a join public.profiles b on b.id = p_b
    where a.id = p_a and a.college_id is not null and a.college_id = b.college_id
  );
$$;

create or replace function public.can_access_chat_media(p_path text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_conv text := split_part(p_path, '/', 1);
begin
  if v_conv !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.is_conversation_member(v_conv::uuid);
end;
$$;

-- ---------- actions ----------
create or replace function public.start_direct_conversation(p_other uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := auth.uid(); v_key text; v_id uuid;
begin
  if v_me is null or not public.is_verified_student() then raise exception 'Only verified students can send messages.'; end if;
  if p_other = v_me then raise exception 'You cannot message yourself.'; end if;
  if not exists (select 1 from public.profiles where id = p_other and is_verified = true and suspended_at is null) then
    raise exception 'That student is not available.';
  end if;
  if public.is_blocked_either(v_me, p_other) then raise exception 'You cannot message this student.'; end if;
  if not public.can_connect(v_me, p_other) then raise exception 'You can message students at your college or your friends.'; end if;
  v_key := least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text);
  select id into v_id from public.conversations where direct_key = v_key;
  if v_id is null then
    insert into public.conversations(kind, created_by, direct_key) values ('direct', v_me, v_key) returning id into v_id;
    insert into public.conversation_members(conversation_id, user_id) values (v_id, v_me), (v_id, p_other);
  end if;
  return v_id;
end;
$$;

create or replace function public.create_group_conversation(p_title text, p_members uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_me uuid := auth.uid(); v_id uuid; v_member uuid;
begin
  if v_me is null or not public.is_verified_student() then raise exception 'Only verified students can create groups.'; end if;
  if nullif(trim(p_title), '') is null or char_length(trim(p_title)) > 80 then raise exception 'Give the group a name of up to 80 characters.'; end if;
  if coalesce(array_length(p_members, 1), 0) < 1 or array_length(p_members, 1) > 49 then raise exception 'Add between 1 and 49 friends.'; end if;
  foreach v_member in array p_members loop
    if v_member = v_me or not public.are_friends(v_me, v_member) then raise exception 'You can only add your friends to a group.'; end if;
    if public.is_blocked_either(v_me, v_member) then raise exception 'You cannot add this student.'; end if;
  end loop;
  insert into public.conversations(kind, title, created_by) values ('group', trim(p_title), v_me) returning id into v_id;
  insert into public.conversation_members(conversation_id, user_id, role) values (v_id, v_me, 'admin');
  insert into public.conversation_members(conversation_id, user_id)
    select v_id, member from (select distinct unnest(p_members) as member) members
    on conflict do nothing;
  return v_id;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void language sql security definer set search_path = ''
as $$
  update public.conversation_members set last_read_at = now()
  where conversation_id = p_conversation and user_id = auth.uid();
$$;

create or replace function public.conversation_unread_counts()
returns table (conversation_id uuid, unread integer)
language sql stable security definer set search_path = ''
as $$
  select m.conversation_id, count(*)::integer
  from public.messages m
  join public.conversation_members cm on cm.conversation_id = m.conversation_id and cm.user_id = auth.uid()
  where m.sender_id <> auth.uid() and m.created_at > cm.last_read_at
  group by m.conversation_id;
$$;

create or replace function public.unread_message_count()
returns integer language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(unread), 0)::integer from public.conversation_unread_counts();
$$;

revoke all on function public.is_conversation_member(uuid), public.can_message_conversation(uuid),
  public.can_connect(uuid, uuid), public.can_access_chat_media(text), public.start_direct_conversation(uuid),
  public.create_group_conversation(text, uuid[]), public.mark_conversation_read(uuid),
  public.conversation_unread_counts(), public.unread_message_count() from public, anon;
grant execute on function public.is_conversation_member(uuid), public.can_message_conversation(uuid),
  public.can_connect(uuid, uuid), public.can_access_chat_media(text), public.start_direct_conversation(uuid),
  public.create_group_conversation(text, uuid[]), public.mark_conversation_read(uuid),
  public.conversation_unread_counts(), public.unread_message_count() to authenticated, service_role;

-- ---------- notifications: new kinds and links ----------
alter table public.notifications add column if not exists conversation_id uuid references public.conversations(id) on delete cascade;
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'friend_request', 'friend_accepted', 'post_like', 'post_comment', 'comment_reply', 'message',
  'community_announcement', 'event_reminder'));
alter table public.notifications add column if not exists community_id uuid;
alter table public.notifications add column if not exists event_id uuid;

drop function if exists public.create_notification(uuid, uuid, text, uuid, uuid);
create or replace function public.create_notification(
  p_recipient uuid, p_actor uuid, p_kind text, p_post uuid, p_comment uuid,
  p_conversation uuid default null, p_community uuid default null, p_event uuid default null
) returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_recipient is null or p_recipient = p_actor then return; end if;
  if public.is_blocked_either(p_recipient, p_actor) then return; end if;
  insert into public.notifications(recipient_id, actor_id, kind, post_id, comment_id, conversation_id, community_id, event_id)
  values (p_recipient, p_actor, p_kind, p_post, p_comment, p_conversation, p_community, p_event);
end;
$$;

-- ---------- message triggers ----------
create or replace function public.after_message_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_member record;
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  for v_member in select user_id from public.conversation_members where conversation_id = new.conversation_id and user_id <> new.sender_id loop
    -- One unread "new message" notification per conversation.
    if not exists (select 1 from public.notifications n where n.recipient_id = v_member.user_id and n.kind = 'message'
                   and n.conversation_id = new.conversation_id and n.read_at is null) then
      perform public.create_notification(v_member.user_id, new.sender_id, 'message', null, null, new.conversation_id);
    end if;
  end loop;
  return new;
end;
$$;
drop trigger if exists messages_after_insert on public.messages;
create trigger messages_after_insert after insert on public.messages
for each row execute function public.after_message_insert();

-- Spam limit: 120 messages per 10 minutes. (Redefines limit_rate with every branch.)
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
  elsif tg_table_name = 'messages' then
    select count(*) into v_count from public.messages where sender_id = new.sender_id and created_at > now() - interval '10 minutes';
    if v_count >= 120 then raise exception 'You are sending messages too quickly. Please slow down.'; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists messages_limit_rate on public.messages;
create trigger messages_limit_rate before insert on public.messages for each row execute function public.limit_rate();

-- ---------- privileges and row-level security ----------
revoke all on public.conversations, public.conversation_members, public.messages from anon, authenticated;
grant select on public.conversations, public.conversation_members to authenticated;
grant select, insert on public.messages to authenticated;
grant all on public.conversations, public.conversation_members, public.messages to service_role;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Members read conversations" on public.conversations;
create policy "Members read conversations" on public.conversations for select to authenticated
using (public.is_conversation_member(id));
drop policy if exists "Members read the member list" on public.conversation_members;
create policy "Members read the member list" on public.conversation_members for select to authenticated
using (public.is_conversation_member(conversation_id));
drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages" on public.messages for select to authenticated
using (public.is_conversation_member(conversation_id));
drop policy if exists "Members send messages" on public.messages;
create policy "Members send messages" on public.messages for insert to authenticated
with check (sender_id = auth.uid() and public.can_message_conversation(conversation_id));

-- Chat attachments: private bucket, members only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "Members read chat media" on storage.objects;
create policy "Members read chat media" on storage.objects for select to authenticated
using (bucket_id = 'chat-media' and public.can_access_chat_media(name));
drop policy if exists "Members upload chat media" on storage.objects;
create policy "Members upload chat media" on storage.objects for insert to authenticated
with check (bucket_id = 'chat-media' and public.can_access_chat_media(name) and public.is_verified_student());

-- Real-time delivery (Supabase Realtime respects the policies above).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members') then
      alter publication supabase_realtime add table public.conversation_members;
    end if;
  end if;
end $$;
