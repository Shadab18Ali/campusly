# Campusly
Your campus. Your people. Your space.

An India-first social network for verified college students: campus feed and stories, friends, private messaging, college communities, events, a student marketplace, notifications, and an administration console.

## Stack
Next.js App Router, TypeScript, Tailwind CSS, Supabase Auth, PostgreSQL with row-level security, and private Supabase Storage. Hosted on Vercel.

## Local setup
1. Install Node.js 20.9 or newer, then run `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the values:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` — browser-safe.
   - `SUPABASE_SERVICE_ROLE_KEY` — **server only**, never expose it.
   - `ADMIN_EMAILS` — comma-separated administrator emails (admins can also be set by database role).
   - `CRON_SECRET` — any long random string; enables the daily event reminders.
3. Run the SQL files in `supabase/migrations/` in numeric order (0001–0021). See `docs/MIGRATIONS.md`.
4. In Supabase Auth, set the Site URL and redirect allow-list (including `/verify` and `/reset-password`).
5. Run `npm run dev`.

## Tests
- `npm run typecheck` and `npm run build`.
- `DATABASE_URL=postgres://postgres:postgres@localhost:5432/campusly_test npm run test:db` — 96 row-level-security and permission tests against a disposable Postgres. Never point this at a real project. See `tests/db/README.md`.

## Documentation
- `docs/FEATURE_AUDIT.md` — what is built and how each feature was verified.
- `docs/DEVELOPMENT_PROGRESS.md` — progress log.
- `docs/MIGRATIONS.md` — migration list, order and status.
- `docs/LAUNCH_CHECKLIST.md` — what the owner must do before real students join.
- `docs/PROJECT_OVERVIEW.md` — product vision.

## Security notes
- Verification documents are private and only viewable by administrators through short-lived links.
- The service-role key is used only in server code. Never commit `.env.local`.
- Row-level security enforces who can see and change data; the browser is never trusted.
- Privacy and terms pages are starter drafts and need legal review before launch.
