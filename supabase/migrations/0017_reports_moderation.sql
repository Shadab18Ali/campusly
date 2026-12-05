-- Reports and moderation. Students report content; admins (server-side, service_role) review reports,
-- hide content, and suspend accounts. Every admin action is written to admin_actions.

alter table public.posts add column if not exists hidden_at timestamptz;
alter table public.post_comments add column if not exists hidden_at timestamptz;
alter table public.profiles add column if not exists suspended_at timestamptz;
alter table public.profiles add column if not exists suspension_reason text;

-- Hidden content disappears for everyone except service_role.
drop policy if exists "Verified students read posts from their college" on public.posts;
create policy "Verified students read posts from their college" on public.posts for select to authenticated
using (public.can_view_author(user_id) and hidden_at is null);

drop policy if exists "Verified students read comments on visible posts" on public.post_comments;
create policy "Verified students read comments on visible posts" on public.post_comments for select to authenticated
using (hidden_at is null and exists (select 1 from public.posts po where po.id = post_id));

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'profile', 'listing')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'harassment', 'inappropriate', 'fake', 'other')),
  details text check (details is null or char_length(details) <= 500),
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by text,
  unique (reporter_id, target_type, target_id)
);
create index if not exists reports_status_idx on public.reports(status, created_at desc);

create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  action text not null,
  target_type text,
  target_id uuid,
  note text,
  created_at timestamptz not null default now()
);

revoke all on public.reports, public.admin_actions from anon, authenticated;
grant select, insert on public.reports to authenticated;
grant all on public.reports, public.admin_actions to service_role;
alter table public.reports enable row level security;
alter table public.admin_actions enable row level security; -- no policies: only service_role can read or write

drop policy if exists "Students read own reports" on public.reports;
create policy "Students read own reports" on public.reports for select to authenticated using (reporter_id = auth.uid());
drop policy if exists "Verified students file reports" on public.reports;
create policy "Verified students file reports" on public.reports for insert to authenticated
with check (reporter_id = auth.uid() and public.is_verified_student()
  and status = 'open' and handled_at is null and handled_by is null);
