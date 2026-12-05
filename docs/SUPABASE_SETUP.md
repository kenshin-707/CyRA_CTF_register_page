# Supabase, Google Apps Script & Single Vercel Deployment Guide

## 1. Create Supabase Project & Run Migrations

1. Create a project in [Supabase](https://supabase.com) and collect:
   - `Project URL` → `VITE_SUPABASE_URL` & `SUPABASE_URL`
   - `anon public` key → `VITE_SUPABASE_ANON_KEY` & `SUPABASE_ANON_KEY`
   - `service_role` key → `SUPABASE_SERVICE_ROLE_KEY` (**Vercel backend environment only — NEVER add `VITE_*`**)
2. Run all SQL migrations and seed in order in the Supabase SQL Editor (or `psql`):

```bash
psql "$DATABASE_URL" -f supabase/migrations/0001_initial_schema.sql
psql "$DATABASE_URL" -f supabase/migrations/0002_rls_and_functions.sql
psql "$DATABASE_URL" -f supabase/migrations/0003_storage_buckets.sql
psql "$DATABASE_URL" -f supabase/migrations/0004_remove_scoreboard.sql
psql "$DATABASE_URL" -f supabase/migrations/0005_email_queue.sql
psql "$DATABASE_URL" -f supabase/migrations/0006_google_drive_documents.sql
psql "$DATABASE_URL" -f supabase/migrations/0007_remove_internal_awards.sql
psql "$DATABASE_URL" -f supabase/migrations/0008_schema_grants.sql
psql "$DATABASE_URL" -f supabase/seed/0001_event_config.sql
```

3. Create your administrator user in **Supabase Dashboard → Authentication → Users**, copy its UUID, and register it in `public.admin_users`:

```sql
INSERT INTO public.admin_users (id, email, full_name, role, is_active)
VALUES (
  '<AUTH_USER_UUID>',
  'admin@sreesakthi.edu.in',
  'CyRA Lead Administrator',
  'super_admin',
  true
);
```

---

## 2. Deploy Google Apps Script Bridge (No GCP Project Required)

Follow [`google-apps-script/README.md`](../google-apps-script/README.md) to:
1. Create a Web App project at `https://script.google.com/` with the `.gs` files and `appsscript.json`.
2. Store `GOOGLE_DRIVE_ROOT_FOLDER_ID` and `APPS_SCRIPT_SHARED_SECRET` in Apps Script **Script Properties**.
3. Deploy the Web App and copy `APPS_SCRIPT_WEB_APP_URL`.

---

## 3. Deploy as ONE Vercel Project

1. Connect this GitHub repository to a single Vercel project (root directory `.`).
2. Add all variables from `.env.example` in **Vercel → Project Settings → Environment Variables**, including:
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `APPS_SCRIPT_WEB_APP_URL`, `APPS_SCRIPT_SHARED_SECRET`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`
   - `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_DAILY_LIMIT=90`, `CREDENTIAL_ENCRYPTION_KEY`
3. Deploy — [vercel.json](../vercel.json) builds `apps/registration/dist` and serves `/`, `/register`, `/k3nsh1n/*`, and `/api/*` from the same domain.
4. Verify `GET https://your-domain.vercel.app/api/health` returns `"database": "supabase"` and `"storage": "google_apps_script_drive"`.
