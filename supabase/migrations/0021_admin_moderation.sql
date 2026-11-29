-- Administration and moderation. Every action runs in one database function that applies the change
-- and writes the audit record together. These functions can only be called with the service role key,
-- which the Next.js server uses after checking that the caller is an administrator.

create table if not exists public.admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references public.profiles(id) on delete set null,
  admin_email text,
  action text not null,
  target_type text,
  target_id uuid,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log(created_at desc);
revoke all on public.admin_audit_log from anon, authenticated;
grant all on public.admin_audit_log to service_role;
alter table public.admin_audit_log enable row level security;

create or replace function public.admin_moderate(
  p_admin uuid, p_admin_email text, p_action text, p_target uuid, p_note text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_type text; v_rows integer; v_role text;
begin
  if p_admin is null or not exists (select 1 from public.profiles where id = p_admin) then
    raise exception 'Admin profile is missing.';
  end if;

  if p_action in ('suspend_user', 'unsuspend_user', 'revoke_verification') then
    select role into v_role from public.profiles where id = p_target;
    if v_role is null then raise exception 'User not found.'; end if;
    if p_action <> 'unsuspend_user' and p_target = p_admin then raise exception 'You cannot do this to your own account.'; end if;
    if p_action <> 'unsuspend_user' and v_role = 'admin' then raise exception 'Administrator accounts cannot be changed here.'; end if;
  end if;

  v_type := case
    when p_action in ('suspend_user', 'unsuspend_user', 'revoke_verification') then 'user'
    when p_action = 'remove_post' then 'post'
    when p_action = 'remove_comment' then 'comment'
    when p_action in ('remove_listing', 'restore_listing') then 'listing'
    when p_action = 'delete_community' then 'community'
    when p_action in ('resolve_report', 'dismiss_report') then 'report'
    else null end;
  if v_type is null then raise exception 'Unknown action.'; end if;

  if p_action = 'suspend_user' then
    if nullif(trim(p_note), '') is null then raise exception 'A reason is required to suspend an account.'; end if;
    update public.profiles set suspended_at = now(), suspended_reason = trim(p_note) where id = p_target;
  elsif p_action = 'unsuspend_user' then
    update public.profiles set suspended_at = null, suspended_reason = null where id = p_target;
  elsif p_action = 'revoke_verification' then
    update public.profiles set is_verified = false where id = p_target;
  elsif p_action = 'remove_post' then
    delete from public.posts where id = p_target;
  elsif p_action = 'remove_comment' then
    delete from public.post_comments where id = p_target;
  elsif p_action = 'remove_listing' then
    update public.listings set status = 'removed' where id = p_target;
  elsif p_action = 'restore_listing' then
    update public.listings set status = 'active' where id = p_target and status = 'removed';
  elsif p_action = 'delete_community' then
    delete from public.communities where id = p_target;
  elsif p_action in ('resolve_report', 'dismiss_report') then
    update public.reports
      set status = case when p_action = 'resolve_report' then 'actioned' else 'dismissed' end,
          resolved_by = p_admin, resolution_note = nullif(trim(p_note), ''), resolved_at = now()
      where id = p_target and status = 'open';
  end if;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then raise exception 'Nothing was changed. The item may no longer exist.'; end if;

  insert into public.admin_audit_log(admin_id, admin_email, action, target_type, target_id, note)
  values (p_admin, p_admin_email, p_action, v_type, p_target, nullif(trim(p_note), ''));
end;
$$;

create or replace function public.admin_save_college(
  p_admin uuid, p_admin_email text, p_id uuid, p_name text, p_city text default null, p_state text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if p_admin is null or not exists (select 1 from public.profiles where id = p_admin) then raise exception 'Admin profile is missing.'; end if;
  if nullif(trim(p_name), '') is null or char_length(trim(p_name)) > 150 then raise exception 'Enter a college name of up to 150 characters.'; end if;
  if p_id is null then
    insert into public.colleges(name, city, state) values (trim(p_name), nullif(trim(p_city), ''), nullif(trim(p_state), '')) returning id into v_id;
  else
    update public.colleges set name = trim(p_name), city = nullif(trim(p_city), ''), state = nullif(trim(p_state), '') where id = p_id returning id into v_id;
    if v_id is null then raise exception 'College not found.'; end if;
  end if;
  insert into public.admin_audit_log(admin_id, admin_email, action, target_type, target_id, note)
  values (p_admin, p_admin_email, case when p_id is null then 'create_college' else 'update_college' end, 'college', v_id, trim(p_name));
  return v_id;
end;
$$;

create or replace function public.admin_delete_college(p_admin uuid, p_admin_email text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_name text;
begin
  if p_admin is null or not exists (select 1 from public.profiles where id = p_admin) then raise exception 'Admin profile is missing.'; end if;
  if exists (select 1 from public.profiles where college_id = p_id) then raise exception 'This college still has students. Move or remove them first.'; end if;
  delete from public.colleges where id = p_id returning name into v_name;
  if v_name is null then raise exception 'College not found.'; end if;
  insert into public.admin_audit_log(admin_id, admin_email, action, target_type, target_id, note)
  values (p_admin, p_admin_email, 'delete_college', 'college', p_id, v_name);
end;
$$;

revoke all on function public.admin_moderate(uuid, text, text, uuid, text), public.admin_save_college(uuid, text, uuid, text, text, text),
  public.admin_delete_college(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.admin_moderate(uuid, text, text, uuid, text), public.admin_save_college(uuid, text, uuid, text, text, text),
  public.admin_delete_college(uuid, text, uuid) to service_role;
