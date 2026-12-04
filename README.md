# CyRA CTF 1.0 — Unified Vercel Platform (Supabase + Google Apps Script + Google Drive + Resend)

Full-stack registration platform, **Google Apps Script → Google Drive** private document vault, Resend credential mailer, and isolated operations console (`/k3nsh1n`) for **CyRA CTF 1.0**, served from a **single Vercel deployment** on one domain.

## Architecture

```text
PUBLIC REGISTRATION WEBSITE (/, /register)
        │
        ▼
VERCEL BACKEND API (/api/*)  ────►  SUPABASE (PostgreSQL, Auth, RLS, Metadata)
        │                             & RESEND (90/day Confirmation + Credentials)
        │ HMAC-SHA256 Signed Server-to-Server Request (timestamp + nonce)
        ▼
GOOGLE APPS SCRIPT WEB APP (google-apps-script/)
        │
        ▼
GOOGLE DRIVE (Private CyRA_CTF_2027/ Vault)
```

- **Public Website (`/`, `/register`)**: React/Vite experience preserving `CalligraphyLoader`, `SakuraCanvas`, competition details, timeline, prizes, accommodation/food, and the 4-step registration wizard (`₹250` per participant, max `4` members). Zero admin links and zero scoreboards.
- **Administrator Portal (`/k3nsh1n/*`)**: Lazy-loaded independent admin interface (`/k3nsh1n`, `/k3nsh1n/dashboard`, `/k3nsh1n/teams`, `/k3nsh1n/internal-participants`, `/k3nsh1n/external-participants`, `/k3nsh1n/payments`, `/k3nsh1n/documents`, `/k3nsh1n/credentials`, `/k3nsh1n/export`, `/k3nsh1n/emails`, `/k3nsh1n/config`, `/k3nsh1n/settings`).
- **Document Storage**: **Google Apps Script Web App** handles all folder/file operations (`CyRA_CTF_2027/Participant_IDs`, `Payment_Proofs`, `Additional_Documents`, `Archived_Documents`), avoiding direct GCP OAuth/Drive API setup while keeping every Drive file strictly private.

---

## Repository Layout

- `google-apps-script/` — Standalone Apps Script Web App (`Code.gs`, `DriveService.gs`, `Authentication.gs`, `Configuration.gs`, `appsscript.json`, `README.md`)
- `api/index.ts` — Vercel Serverless Function mounting all `/api/*` endpoints
- `apps/registration/` — Unified frontend serving `/` and `/register` (public) + `/k3nsh1n/*` (admin)
- `services/credential-service/` — Modular backend (`lib/appsScriptAuth.ts`, `services/googleAppsScriptService.ts`, `services/registrationService.ts`, `services/documentAdminService.ts`, `services/credentialService.ts`, `services/emailQueueService.ts`, `security/auth.ts`, `storage/googleDriveService.ts`)
- `supabase/migrations/` — PostgreSQL migrations `0001`–`0006`
- `vercel.json` — Single-deployment build, `/api/*` routing, SPA fallback, and `X-Robots-Tag: noindex, nofollow` for `/k3nsh1n`

---

## Quick Start & Guides

- Apps Script setup & deployment: [`google-apps-script/README.md`](google-apps-script/README.md)
- Supabase & single Vercel deployment: [`docs/SUPABASE_SETUP.md`](docs/SUPABASE_SETUP.md)
- Security & CSV export workflow: [`docs/DEPLOYMENT_AND_CREDENTIAL_EXPORT.md`](docs/DEPLOYMENT_AND_CREDENTIAL_EXPORT.md)
- Resend & 90/day email queue: [`docs/RESEND_SETUP.md`](docs/RESEND_SETUP.md)

### Verification Commands

```bash
npm run lint
npm run build
npm test
# Test live deployed Apps Script bridge once APPS_SCRIPT_* env vars are set:
npm --prefix services/credential-service run test:apps-script
```
