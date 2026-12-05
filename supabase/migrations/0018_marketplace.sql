-- Campus marketplace: students list items for sale within their own college.
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles(id) on delete cascade,
  college_id uuid not null references public.colleges(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 100),
  description text check (description is null or char_length(description) <= 1000),
  price_inr integer check (price_inr is null or price_inr between 0 and 10000000),
  category text not null default 'other' check (category in ('books', 'electronics', 'furniture', 'clothing', 'tickets', 'other')),
  image_path text,
  status text not null default 'active' check (status in ('active', 'sold')),
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists listings_college_idx on public.listings(college_id, created_at desc);
create index if not exists listings_seller_idx on public.listings(seller_id);

revoke all on public.listings from anon, authenticated;
grant select, insert, delete on public.listings to authenticated;
grant update (title, description, price_inr, category, image_path, status, updated_at) on public.listings to authenticated;
grant all on public.listings to service_role;
alter table public.listings enable row level security;

drop policy if exists "Students read listings from their college" on public.listings;
create policy "Students read listings from their college" on public.listings for select to authenticated
using (
  hidden_at is null
  and public.is_verified_student()
  and not public.is_blocked_either(seller_id, auth.uid())
  and (seller_id = auth.uid() or exists (
    select 1 from public.profiles p where p.id = auth.uid() and p.college_id = listings.college_id))
);
drop policy if exists "Students list items for their college" on public.listings;
create policy "Students list items for their college" on public.listings for insert to authenticated
with check (
  seller_id = auth.uid() and public.is_verified_student()
  and status = 'active' and hidden_at is null
  and college_id = (select p.college_id from public.profiles p where p.id = auth.uid())
);
drop policy if exists "Sellers edit own listings" on public.listings;
create policy "Sellers edit own listings" on public.listings for update to authenticated
using (seller_id = auth.uid() and hidden_at is null) with check (seller_id = auth.uid());
drop policy if exists "Sellers delete own listings" on public.listings;
create policy "Sellers delete own listings" on public.listings for delete to authenticated using (seller_id = auth.uid());
