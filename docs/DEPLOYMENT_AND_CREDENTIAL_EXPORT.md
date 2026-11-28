# Deployment & Credential Export Guide

## 1. Replacing `payment_qr.jpeg` Without Code Changes

Drop your official payment QR image at:

```text
apps/registration/public/payment_qr.jpeg
```

Redeploy the public registration app. Until `payment_qr.jpeg` is added, Step 4 displays a clean placeholder automatically. Alternatively, update `event_config.payment_qr_path` from the Admin Portal's **Event Configuration** module.

## 2. Generating the AES-256-GCM Encryption Key

Generate a 32-byte (64-hex-character) encryption key for `/services/credential-service`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Store it **only** in `services/credential-service/.env` (`CREDENTIAL_ENCRYPTION_KEY`) and set `CREDENTIAL_ENCRYPTION_KEY_VERSION=v1`.

## 3. Deploying the Three Independent Applications

### Application A — Public Registration Website (`/apps/registration` on Vercel)
1. Set **Root Directory** to `apps/registration` (ensure Vercel's "Include source files outside of the Root Directory" is enabled so `/shared` resolves).
2. Build Command: `npm run build` · Output Directory: `dist`.
3. Environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_CREDENTIAL_SERVICE_URL`

### Application B — Administrator Portal (`/apps/admin` on Vercel)
1. Deploy as a **separate** Vercel project (e.g. `https://cyra-admin.example.com`).
2. Set **Root Directory** to `apps/admin`.
3. Build Command: `npm run build` · Output Directory: `dist`.
4. Environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_CREDENTIAL_SERVICE_URL`
   - `VITE_PUBLIC_SITE_URL`

### Shared Backend — Credential Service (`/services/credential-service` on Render / Railway / Fly.io / VPS)
1. Set Root Directory to `services/credential-service`.
2. Build Command: `npm run build` · Start Command: `npm start`.
3. Set `CORS_ORIGIN` to include both deployed frontend origins (comma-separated, e.g. `https://cyra-ctf.example.com,https://cyra-admin.example.com`).
4. Set all backend secrets (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `CREDENTIAL_ENCRYPTION_KEY`, `CREDENTIAL_ENCRYPTION_KEY_VERSION`).

## 4. Credential Generation, Email Dispatch & Authorized Export Workflow

1. **Verify Payment & Team**: In the Admin Portal → **Team Registrations** or **Payment Verification**, inspect the signed-URL college IDs and payment screenshot, then click **Approve Payment & Registration**.
2. **Generate Passwords**: Open **Credential Management** and click **Generate Passwords (Approved)**. One CSPRNG 16-char password is generated per participant and encrypted with AES-256-GCM.
3. **Send Credentials via Resend**: Open **Email Delivery Status** and click **Send Pending Credentials** (or **Retry Failed Emails**).
4. **Export Credentials CSV for CTF Platform Import**:
   - Open **Credential Export**.
   - Acknowledge the sensitive data warning, enter an audit justification reason, and **re-enter your Supabase Admin password**.
   - The backend verifies your JWT, verifies your password, records an entry in `credential_export_audit_logs`, decrypts passwords in memory, and streams the CSV.
5. **Provision Platform Accounts**: After creating accounts on the CTF platform, toggle each participant's status to `platform_account_provisioned` in **Credential Management**.
