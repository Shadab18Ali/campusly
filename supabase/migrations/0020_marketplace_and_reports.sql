-- Student marketplace (no payments) and a general reporting system.
-- Listings are visible to students at the same college. Photos live in their own bucket so a
-- private account does not hide its listings' photos. Reports go to administrators only.

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  college_id uuid not null references public.colleges(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 100),
  description text check (char_length(description) <= 2000),
  price numeric(10, 2) not null check (price >= 0 and price <= 10000000),
  category text not null check (category in ('books', 'electronics', 'furniture', 'clothing', 'stationery', 'sports', 'other')),
  condition text not null check (condition in ('new', 'like_new', 'good', 'fair')),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 5),
  status text not null default 'active' check (status in ('active', 'sold', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists listings_college_idx on public.listings(college_id, status, created_at desc);
create index if not exists listings_seller_idx on public.listings(seller_id);

create or replace function public.touch_listing()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end; $$;
drop trigger if exists listings_touch on public.listings;
create trigger listings_touch before update on public.listings for each row execute function public.touch_listing();

-- Spam limit: 10 new listings per day.
create or replace function public.limit_listings()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.listings where seller_id = new.seller_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'You have reached the daily listing limit.';
  end if;
  return new;
end;
$$;
drop trigger if exists listings_limit on public.listings;
create trigger listings_limit before insert on public.listings for each row execute function public.limit_listings();

-- Listing photos: readable by students at the seller's college (and the seller).
create or replace function public.can_view_marketplace_media(p_path text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare v_owner text := split_part(p_path, '/', 1);
begin
  if v_owner !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  if not public.is_verified_student() then return false; end if;
  if v_owner::uuid = auth.uid() then return true; end if;
  return public.author_active(v_owner::uuid)
    and not public.is_blocked_either(auth.uid(), v_owner::uuid)
    and exists (select 1 from public.profiles o where o.id = v_owner::uuid and o.college_id is not null and o.college_id = public.my_college_id());
end;
$$;
revoke all on function public.can_view_marketplace_media(text) from public, anon;
grant execute on function public.can_view_marketplace_media(text) to authenticated, service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marketplace-media', 'marketplace-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
drop policy if exists "Students read listing photos at their college" on storage.objects;
create policy "Students read listing photos at their college" on storage.objects for select to authenticated
using (bucket_id = 'marketplace-media' and public.can_view_marketplace_media(name));
drop policy if exists "Students upload own listing photos" on storage.objects;
create policy "Students upload own listing photos" on storage.objects for insert to authenticated
with check (bucket_id = 'marketplace-media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_verified_student());
drop policy if exists "Students delete own listing photos" on storage.objects;
create policy "Students delete own listing photos" on storage.objects for delete to authenticated
using (bucket_id = 'marketplace-media' and (storage.foldername(name))[1] = auth.uid()::text);

-- Reports
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'listing', 'user', 'community')),
  target_id uuid not null,
  reason text not null check (char_length(trim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolution_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  unique (reporter_id, target_type, target_id)
);
create index if not exists reports_status_idx on public.reports(status, created_at desc);

create or replace function public.limit_reports()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (select count(*) from public.reports where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have reached the daily report limit.';
  end if;
  return new;
end;
$$;
drop trigger if exists reports_limit on public.reports;
create trigger reports_limit before insert on public.reports for each row execute function public.limit_reports();

-- Privileges and policies
revoke all on public.listings, public.reports from anon, authenticated;
grant select, insert, delete on public.listings to authenticated;
grant update (title, description, price, category, condition, image_paths, status) on public.listings to authenticated;
grant select, insert on public.reports to authenticated;
grant all on public.listings, public.reports to service_role;
alter table public.listings enable row level security;
alter table public.reports enable row level security;

drop policy if exists "Students browse listings at their college" on public.listings;
create policy "Students browse listings at their college" on public.listings for select to authenticated
using (public.is_verified_student() and (
  seller_id = auth.uid()
  or (college_id = public.my_college_id() and status <> 'removed'
      and public.author_active(seller_id) and not public.is_blocked_either(auth.uid(), seller_id))
));
drop policy if exists "Students create listings" on public.listings;
create policy "Students create listings" on public.listings for insert to authenticated
with check (seller_id = auth.uid() and public.is_verified_student()
            and college_id = public.my_college_id() and status = 'active');
drop policy if exists "Sellers edit their listings" on public.listings;
create policy "Sellers edit their listings" on public.listings for update to authenticated
using (seller_id = auth.uid() and status <> 'removed')
with check (seller_id = auth.uid() and status in ('active', 'sold'));
drop policy if exists "Sellers delete their listings" on public.listings;
create policy "Sellers delete their listings" on public.listings for delete to authenticated
using (seller_id = auth.uid());

drop policy if exists "Students file reports" on public.reports;
create policy "Students file reports" on public.reports for insert to authenticated
with check (reporter_id = auth.uid() and public.is_verified_student());
drop policy if exists "Students see their own reports" on public.reports;
create policy "Students see their own reports" on public.reports for select to authenticated
using (reporter_id = auth.uid());
