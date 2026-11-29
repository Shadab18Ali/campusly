# Database migrations

Apply the files in `supabase/migrations/` **in numeric order** in the Supabase SQL Editor, one file at a time, and check each shows "Success". Do not re-run a file that is already applied. Test on a non-production project first.

Every migration is also applied to a disposable Postgres by `npm run test:db` (see `tests/db/README.md`), which runs 96 security tests.

| # | File | Purpose |
|---|---|---|
| 0001 | `campusly_phase1` | colleges, profiles, verification requests, private verification bucket |
| 0002 | `profile_bootstrap` | creates a profile when someone signs up |
| 0003 | `profile_edit_permissions` | students edit only ordinary profile fields |
| 0004 | `campus_social` | posts, likes, comments, saved posts, stories, events, clubs, campus media bucket |
| 0005 | `admin_verification_review` | verification audit table and the admin review function |
| 0006 | `profile_visibility_hardening` | profiles readable by owner and verified students only |
| 0007 | `college_scoped_visibility` | posts and stories visible within a college |
| 0008 | `least_privilege_grants` | removes risky default table grants; fixes events/clubs policy |
| 0009 | `block_self_review` | admins cannot review their own verification |
| 0010 | `service_role_grants` | table access for the server role |
| 0011 | `comment_replies` | replies to comments |
| 0012 | `friends_and_blocking` | friendships and blocks |
| 0013 | `notifications` | notification triggers and inbox |
| 0014 | `friends_see_posts` | friends see each other's posts across colleges |
| 0015 | `hardening_and_stories` | spam limits, media follows visibility, one pending verification, safer post edits, video stories and reactions |
| 0016 | `profiles_photos_privacy_suspension` | profile and cover photos, private accounts, account suspension |
| 0017 | `messaging` | one-to-one and group messaging, attachments, read receipts |
| 0018 | `communities` | college communities, roles, announcements |
| 0019 | `events` | events, RSVPs, reminders |
| 0020 | `marketplace_and_reports` | marketplace listings and the reports system |
| 0021 | `admin_moderation` | moderation functions and the admin audit log |

## Status on the shared Supabase project

Applied and checked by query (reported by the project owner): **0001 – 0014**.
Written and tested locally, **not yet applied**: **0015 – 0021**.

Merge the code only after applying the migrations it needs. In particular the new dashboard and messaging pages need 0015 – 0017, and the admin console needs 0021.

## Useful checks

Read-only audit of the live database: `supabase/audit/read_only_audit.sql`.

## Granting administrator access

Admin access is granted by **either** the `ADMIN_EMAILS` setting **or** the database role. To promote someone by role, run this in the SQL Editor (students cannot do this themselves):

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'person@example.com');
```
