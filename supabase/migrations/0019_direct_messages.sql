-- Direct messages. Friends can message each other. Marketplace buyers can message a seller about a
-- listing (the first message must reference the listing); after that the pair may keep talking.
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  listing_id uuid references public.listings(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint messages_not_self check (sender_id <> recipient_id)
);
create index if not exists messages_recipient_idx on public.messages(recipient_id, created_at desc);
create index if not exists messages_sender_idx on public.messages(sender_id, created_at desc);

revoke all on public.messages from anon, authenticated;
grant select, insert on public.messages to authenticated;
grant update (read_at) on public.messages to authenticated;
grant all on public.messages to service_role;
alter table public.messages enable row level security;

drop policy if exists "Participants read messages" on public.messages;
create policy "Participants read messages" on public.messages for select to authenticated
using (auth.uid() in (sender_id, recipient_id) and public.is_verified_student()
  and not public.is_blocked_either(sender_id, recipient_id));

drop policy if exists "Verified students send messages" on public.messages;
create policy "Verified students send messages" on public.messages for insert to authenticated
with check (
  sender_id = auth.uid() and public.is_verified_student() and read_at is null
  and not public.is_blocked_either(sender_id, recipient_id)
  and exists (select 1 from public.profiles p where p.id = recipient_id and p.is_verified = true)
  and (
    public.are_friends(sender_id, recipient_id)
    or (listing_id is not null and exists (select 1 from public.listings l where l.id = listing_id and l.seller_id = recipient_id))
    or exists (select 1 from public.messages m
               where m.listing_id is not null
                 and ((m.sender_id = sender_id and m.recipient_id = recipient_id)
                   or (m.sender_id = recipient_id and m.recipient_id = sender_id)))
  )
);

drop policy if exists "Recipients mark messages read" on public.messages;
create policy "Recipients mark messages read" on public.messages for update to authenticated
using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
