# Campusly — Feature audit

Last updated: 29 November 2026 · Branch: `claude/fervent-newton-ugblzy` (not yet merged to `main`)

## What "verified" means here

| Level | Meaning |
|---|---|
| **LIVE-TESTED** | The project owner used it on the live site and reported it working. |
| **DB-TESTED** | Covered by `npm run test:db` (96 tests against Postgres 16 with every migration applied). |
| **BUILD-ONLY** | Typecheck and production build pass, route behaviour checked over HTTP. The screen has **not** been used in a browser. |

Nothing below has been tested by email delivery, Realtime, or Vercel cron, because those need your project.

## Status by feature

| Feature | Status | Notes / files |
|---|---|---|
| Sign up, email confirmation, login, logout | LIVE-TESTED | `app/signup`, `app/login`, `middleware.ts` |
| Password reset | BUILD-ONLY | `app/forgot-password`, `app/reset-password` |
| Protected routes | LIVE-TESTED + HTTP-TESTED | `middleware.ts`; every page redirects logged-out visitors |
| Student verification: upload, pending, status, rejection reason | LIVE-TESTED (upload, pending); status/reason screen BUILD-ONLY | `app/verify` |
| Admin review: preview, approve, reject, audit | LIVE-TESTED + DB-TESTED | `app/admin/verifications`, migration 0005, 0009 |
| Admin cannot review their own request | LIVE-TESTED + DB-TESTED | migration 0009 |
| Campus feed, posts, photos | LIVE-TESTED | `app/dashboard` |
| Likes, comments, replies | LIVE-TESTED | migrations 0004, 0011 |
| Edit and delete own posts, load more, saved state, share links | BUILD-ONLY (rules DB-TESTED) | rewritten `app/dashboard`, `app/post/[id]` |
| Stories: image | LIVE-TESTED | |
| Stories: video, viewer, reactions, 24h expiry | DB-TESTED; viewer BUILD-ONLY | migration 0015 |
| Friends: request, accept, decline, cancel, remove, block | LIVE-TESTED + DB-TESTED | `app/friends`, 0012 |
| Friends see each other's posts | LIVE-TESTED (reported working) + DB-TESTED | 0014 |
| Notifications (friend, like, comment, reply) | DB-TESTED; applied; live result not reported | `app/notifications`, 0013 |
| Profile photo, cover photo, privacy, public profile page | DB-TESTED; screens BUILD-ONLY | `app/profile`, `app/students/[id]`, 0016 |
| Explore: search students and colleges, suggestions, popular posts | BUILD-ONLY | `app/explore` |
| Messaging: direct, group, attachments, read receipts, unread, presence | DB-TESTED; screens BUILD-ONLY; needs Realtime for live delivery | `app/messages`, 0017 |
| Communities, roles, announcements | DB-TESTED; screens BUILD-ONLY | `app/communities`, 0018 |
| Events, RSVP, reminders | DB-TESTED; screens BUILD-ONLY; reminders need `CRON_SECRET` | `app/events`, `app/api/cron`, 0019 |
| Marketplace, photos, search, contact seller | DB-TESTED; screens BUILD-ONLY | `app/marketplace`, 0020 |
| Reporting | DB-TESTED; screen BUILD-ONLY | `app/report`, 0020 |
| Admin console: users, suspension, reports, posts, listings, communities, colleges, audit log | DB-TESTED; API refusals HTTP-TESTED; screens BUILD-ONLY | `app/admin`, `app/api/admin`, 0021 |
| Spam limits | DB-TESTED | 0015, 0017, 0020 |
| Security headers | HTTP-TESTED | `next.config.ts` |
| Privacy and terms pages | Starter drafts — **legal review needed** | |

## Security findings (all addressed unless noted)

| Finding | Status |
|---|---|
| Any signed-in user could read every profile | Fixed (0006) |
| Posts visible across colleges | Fixed (0007) |
| `TRUNCATE` granted to `anon` and `authenticated`; social tables missing grants | Fixed (0008), confirmed on the live database |
| Events and clubs policy compared a column with itself | Fixed (0008) |
| Student pages guarded only in the browser | Fixed (middleware) |
| Admin POST had no cross-site check | Fixed |
| Admin could approve their own request | Fixed (0009) |
| Server role had no table access on this project | Fixed (0010) |
| Feed query ambiguous (`profiles` linked three ways) | Fixed in code |
| Suspended accounts could still write (older policies ignored suspension) | Found by a test; fixed (0016) |
| Photos readable by any verified student who knew the path | Fixed (0015); media now follows post visibility |
| No spam limits | Fixed (limits on posts, comments, requests, stories, messages, listings, reports) |
| No security headers | Fixed |
| Duplicate pending verification requests | Fixed (0015) |
| Admin access only by email list | Improved: email list **or** database role |
| **Open:** production shares the test database | Owner action |
| **Open:** no content scanning of images; moderation is report-driven | By design for now |
| **Open:** `postcss` advisory in Next.js build tooling | Needs a Next.js major upgrade |
| **Open:** legal review | Owner action |
