# Supabase Setup Guide — CyRA CTF 1.0

## 1. Create Supabase Project

1. Sign in to [Supabase](https://supabase.com) and create a project for **CyRA CTF 1.0**.
2. Note your credentials from **Project Settings → API**:
   - `Project URL` → `VITE_SUPABASE_URL` (both frontends) & `SUPABASE_URL` (backend)
   - `anon public` key → `VITE_SUPABASE_ANON_KEY` (both frontends) & `SUPABASE_ANON_KEY` (backend)
   - `service_role secret` key → `SUPABASE_SERVICE_ROLE_KEY` (**`/services/credential-service` ONLY — never expose to `/apps/registration` or `/apps/admin`**)

## 2. Run Database Migrations & Seed

Execute the SQL files in order using the Supabase SQL Editor or `psql`:

```bash
psql "$DATABASE_URL" -f supabase/migrations/0001_initial_schema.sql
psql "$DATABASE_URL" -f supabase/migrations/0002_rls_and_functions.sql
psql "$DATABASE_URL" -f supabase/migrations/0003_storage_buckets.sql
psql "$DATABASE_URL" -f supabase/migrations/0004_remove_scoreboard.sql
psql "$DATABASE_URL" -f supabase/seed/0001_event_config.sql
```

### Security Highlights
- **Server-side fee enforcement**: `register_team()` computes `team_size * 250` on the database server, and `trg_enforce_payment_amount` rejects any mismatched payment insert/update.
- **Row Level Security**: Enabled on all tables. Public users can read `event_config` and submit teams only through `register_team()`. Only verified active admins in `admin_users` can query registrations, participants, payments, and audit logs.
- **Column-level protection**: `SELECT (encrypted_password)` on `ctf_credentials` is explicitly revoked from `anon` and `authenticated` roles so browser clients can never read encrypted passwords.
- **Private Storage Buckets**: `college-ids` (5 MB, JPG/PNG/WebP) and `payment-screenshots` (5 MB, JPG/PNG/PDF) are created with `public = false`. Only verified active admins can read files via short-lived signed URLs.

## 3. Create the Initial Administrator User

1. In Supabase Dashboard → **Authentication → Users**, click **Add user** and create your admin account (e.g. `admin@sreesakthi.edu.in`).
2. Copy the user's UUID (`id`) and run in the SQL Editor:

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

3. Log in on the independent Admin Portal (`/apps/admin`) using that email and password.
