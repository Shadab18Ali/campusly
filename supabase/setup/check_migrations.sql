-- Campusly: which migrations are applied? Read-only. Paste in Supabase SQL Editor and Run.
-- Result: one row per migration with applied = true/false.
select m, applied from (values
 ('0001 base tables', to_regclass('public.profiles') is not null and to_regclass('public.student_verifications') is not null),
 ('0002 profile bootstrap trigger', exists(select 1 from pg_trigger where tgname ilike '%auth%user%' or tgname ilike '%new_user%' or tgname ilike '%profile%') or exists(select 1 from pg_proc where proname ilike '%handle_new_user%')),
 ('0003 profile edit permissions', exists(select 1 from pg_trigger where tgrelid='public.profiles'::regclass and not tgisinternal)),
 ('0004 campus social tables', to_regclass('public.posts') is not null and to_regclass('public.post_comments') is not null and to_regclass('public.stories') is not null),
 ('0005 admin verification review', exists(select 1 from pg_proc where proname='admin_review_student_verification')),
 ('0006 profile visibility', exists(select 1 from pg_proc where proname='is_verified_student')),
 ('0007 college-scoped visibility', exists(select 1 from pg_proc where proname='can_view_author')),
 ('0008 least-privilege grants', has_table_privilege('authenticated','public.posts','DELETE') and not has_table_privilege('authenticated','public.profiles','DELETE')),
 ('0009 block self review', exists(select 1 from pg_proc where proname='admin_review_student_verification' and prosrc ilike '%own%')),
 ('0010 service_role grants', has_table_privilege('service_role','public.profiles','SELECT')),
 ('0011 comment replies', exists(select 1 from information_schema.columns where table_name='post_comments' and column_name='parent_id')),
 ('0012 friends and blocking', to_regclass('public.friendships') is not null and to_regclass('public.user_blocks') is not null),
 ('0013 notifications', to_regclass('public.notifications') is not null),
 ('0014 friends see posts', exists(select 1 from pg_proc where proname='are_friends')),
 ('0015 post kind', exists(select 1 from information_schema.columns where table_name='posts' and column_name='kind')),
 ('0016 events, RSVP, clubs, avatars', to_regclass('public.event_rsvps') is not null and to_regclass('public.saved_events') is not null and to_regclass('public.club_members') is not null),
 ('0017 reports and moderation', to_regclass('public.reports') is not null and exists(select 1 from information_schema.columns where table_name='posts' and column_name='hidden_at')),
 ('0018 marketplace', to_regclass('public.listings') is not null),
 ('0019 direct messages', to_regclass('public.messages') is not null),
 ('0020 unique usernames', exists(select 1 from information_schema.columns where table_name='profiles' and column_name='username') and exists(select 1 from pg_proc where proname='username_available'))
) as t(m, applied) order by m;
