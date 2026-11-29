# Launch checklist

Things only the project owner can do. Nothing here has been done by the code.

## Before any real student signs up
1. **Separate production database.** Production currently shares one Supabase project with test data. Create a new Supabase project, run migrations 0001 – 0021 in order, and point the Production environment variables at it.
2. **Apply pending migrations** (0015 – 0021) to whichever project you use. See `docs/MIGRATIONS.md`.
3. **Environment variables (Vercel)**: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (Production only, never Preview), `ADMIN_EMAILS`, `CRON_SECRET` (any long random string; enables the daily event reminders).
4. **Supabase Auth**: set the Site URL and redirect allow-list to the production address; configure SMTP so confirmation emails are not rate-limited; keep email confirmation **on**.
5. **Realtime**: confirm Realtime is enabled for the project so messages arrive live.
6. **Vercel Deployment Protection**: decide whether the production site should be public. While it is protected, confirmation-email links open a Vercel login page for anyone outside your team.
7. **Admin accounts**: enable two-factor sign-in on every admin email.
8. **Delete test data**: test accounts and the uploaded test documents in Storage.
9. **Backups**: confirm Supabase backups are enabled for the production project.
10. **Legal review**: have a lawyer review the privacy policy and terms, and set a minimum age, a document retention period and an incident-response process. The pages in the app are starter drafts.

## Known limits
- Real-time messaging and presence need Supabase Realtime; without it the chat still works but needs a page refresh.
- Payments are not implemented on purpose. A separate secure payment design is needed first.
- Admin moderation relies on the `admin_moderate` functions; every action is written to `admin_audit_log`.
- The `npm audit` warning about `postcss` is inside Next.js's build tooling; fixing it needs a major Next.js upgrade.
