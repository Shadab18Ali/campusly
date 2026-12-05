-- Unique usernames (@handle). Case-insensitive uniqueness, format 3-20 chars: a-z 0-9 _ .
alter table public.profiles add column if not exists username text;
alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9_.]{3,20}$');

-- Backfill existing students with a unique handle based on their name.
do $$
declare r record; base text; cand text; n int;
begin
  for r in select id, full_name from public.profiles where username is null loop
    base := left(regexp_replace(lower(coalesce(r.full_name, 'student')), '[^a-z0-9]+', '', 'g'), 14);
    if char_length(base) < 3 then base := 'student'; end if;
    n := 0; cand := base;
    while exists (select 1 from public.profiles where username = cand) loop
      n := n + 1; cand := base || (floor(random() * 9000) + 1000)::int;
      exit when n > 50;
    end loop;
    update public.profiles set username = cand where id = r.id;
  end loop;
end $$;

create unique index if not exists profiles_username_key on public.profiles (lower(username));
grant update (username) on public.profiles to authenticated;

-- Availability check; callable before login (signup form). Returns only a boolean.
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = '' as $$
  select lower(coalesce(p_username, '')) ~ '^[a-z0-9_.]{3,20}$'
    and not exists (select 1 from public.profiles where lower(username) = lower(p_username));
$$;

-- Up to 4 free alternatives for a taken or invalid handle.
create or replace function public.suggest_usernames(p_base text)
returns text[] language plpgsql volatile security definer set search_path = '' as $$
declare base text; out text[] := '{}'; cand text; i int := 0;
begin
  base := left(regexp_replace(lower(coalesce(p_base, '')), '[^a-z0-9_.]+', '', 'g'), 14);
  if char_length(base) < 3 then base := 'student'; end if;
  while coalesce(array_length(out, 1), 0) < 4 and i < 40 loop
    i := i + 1;
    cand := base || (floor(random() * 900) + 100)::int;
    if public.username_available(cand) and not cand = any(out) then out := out || cand; end if;
  end loop;
  return out;
end $$;

revoke all on function public.username_available(text), public.suggest_usernames(text) from public;
grant execute on function public.username_available(text), public.suggest_usernames(text) to anon, authenticated;

-- Signup trigger: use the chosen username if valid and free, otherwise generate one.
create or replace function public.handle_new_campusly_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_college_id uuid; v_college_name text; v_username text;
begin
  v_college_name := nullif(trim(new.raw_user_meta_data ->> 'college_name'), '');
  if v_college_name is not null then
    select id into v_college_id from public.colleges where lower(name) = lower(v_college_name) limit 1;
    if v_college_id is null then
      insert into public.colleges(name) values (v_college_name) returning id into v_college_id;
    end if;
  end if;
  v_username := lower(nullif(trim(new.raw_user_meta_data ->> 'username'), ''));
  if v_username is null or not public.username_available(v_username) then
    v_username := (public.suggest_usernames(coalesce(new.raw_user_meta_data ->> 'full_name', 'student')))[1];
  end if;
  insert into public.profiles(id, full_name, username, college_id, department, course, graduation_year, role, is_verified)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Campusly student'),
    v_username, v_college_id,
    nullif(trim(new.raw_user_meta_data ->> 'department'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'course'), ''),
    case when (new.raw_user_meta_data ->> 'graduation_year') ~ '^20[0-9]{2}$' then (new.raw_user_meta_data ->> 'graduation_year')::integer else null end,
    'student', false
  ) on conflict (id) do nothing;
  return new;
end $$;
