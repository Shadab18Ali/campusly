# Campusly — Development progress

Last updated: 29 November 2026 · Branch: `claude/fervent-newton-ugblzy`

Legend: ✅ complete and tested · [~] built, needs browser testing · [!] blocked or needs the owner

## Delivered earlier (merged to `main`, applied to Supabase 0001 – 0014)
- Verification, admin review, audit, college scoping, least-privilege grants, comment replies, friends and blocking, notifications, friends-see-posts.
- Live-tested by the owner: sign up, login, document upload, admin approval, feed with photos, likes, comments, replies, friends, blocking.

## This round (code complete, **not merged**, migrations 0015 – 0021 **not applied**)

| Item | Status | Files | Migration | Tests | Result |
|---|---|---|---|---|---|
| Audit and error review | ✅ | `docs/FEATURE_AUDIT.md` | — | typecheck, build, 96 DB tests | pass |
| Spam limits, media access follows visibility, one pending verification, safe post edits | ✅ | — | 0015 | DB tests | 96/96 |
| Dashboard rewrite: edit/delete posts, story viewer, video stories, reactions, saved state, load more, share links | [~] | `app/dashboard`, `app/post/[id]` | 0015 | DB (rules) | needs browser test |
| Verification status and rejection reason screen | [~] | `app/verify` | — | build | needs browser test |
| Profile and cover photos, privacy, suspension, public profile | [~] | `app/profile`, `app/students/[id]` | 0016 | DB tests | needs browser test |
| Explore | [~] | `app/explore` | — | build, HTTP | needs browser test |
| Messaging | [~] | `app/messages` | 0017 | DB tests (9) | needs Realtime + browser test |
| Communities | [~] | `app/communities` | 0018 | DB tests (6) | needs browser test |
| Events and reminders | [~] | `app/events`, `app/api/cron` | 0019 | DB tests (4) | needs `CRON_SECRET` + browser test |
| Marketplace and reports | [~] | `app/marketplace`, `app/report` | 0020 | DB tests (5) | needs browser test |
| Admin console and audit log | [~] | `app/admin`, `app/api/admin`, `lib/admin-guard.ts` | 0021 | DB tests (6), HTTP | needs browser test |
| Security headers | ✅ | `next.config.ts` | — | HTTP | pass |
| Documentation | ✅ | `docs/*`, `README.md` | — | — | done |

## Remaining blockers (owner)
See `docs/LAUNCH_CHECKLIST.md`.
