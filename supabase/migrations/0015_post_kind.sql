-- Post categories for the feed filter chips. Existing posts become 'moment'.
alter table public.posts add column if not exists kind text not null default 'moment';
alter table public.posts drop constraint if exists posts_kind_check;
alter table public.posts add constraint posts_kind_check check (kind in ('moment','question'));
create index if not exists posts_kind_created_idx on public.posts(kind, created_at desc);
