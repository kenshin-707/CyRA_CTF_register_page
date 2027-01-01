# CyRA CTF 1.0

CyRA is a React and TypeScript event site with a team registration wizard, private PDF handling and an administrator portal. This release keeps registration closed, checkout protected and outgoing confirmation delivery paused. The fee is ₹200 per participant for teams of one to four. The college gateway remains pending.

## Architecture

One Vercel project serves Vite assets and the Express API. The browser calls same-origin /api endpoints. The API uses Supabase Auth, opaque cookie sessions and PostgreSQL with restricted RPCs. The event configuration supplies the timeline in Asia/Kolkata and the fee. The server checks payment before accepting a PDF. One signed bound write is used in the optimized path. Confirmation work is queued separately.

| Path | Contents |
|---|---|
| apps/registration | Public SPA, registration, checkout and admin UI |
| services/credential-service | Express routes, session validation, credentials, queue and storage adapters |
| api/index.ts | Vercel handler for the backend |
| shared | Types, configuration defaults and PDF validation workers |
| supabase/fresh and supabase/updates | Bootstrap and reviewed incremental SQL |
| google-apps-script | Dedicated PDF storage bridge and Gmail relay |
| scripts | Local regression checks and restricted operator utilities |
| docs | Deployment, security and recovery instructions |

## Local development

Use Node.js 24 and npm from the repository root.

```sh
npm ci --include=dev
npm --prefix apps/registration ci --include=dev
npm --prefix services/credential-service ci --include=dev
```

For a new clone only, create the two local environment files beside their .env.example templates. Preserve any existing files. Use isolated development resources and the exact local browser origin for both backend origin settings. Never add server credentials to Vite. See the [environment checklist](docs/production/VERCEL_ENV_CHECKLIST.md).

Run npm run dev:api and npm run dev:web in separate terminals. A private local_host.py launcher, where already available, starts both with python3 local_host.py. Use http://127.0.0.1:5173 and the Vite proxy to port 4000. Keep the same hostname for login, cookies and CSRF. Production requires canonical HTTPS.

Run npm test, npm run lint, npm --prefix services/credential-service run build and npm run build. See the [release report](docs/production/FINAL_RELEASE_REPORT.md) for additional database and browser checks. Local launcher files, live configuration, documents and storage inventories are intentionally excluded from Git.

## Operations

- [Database setup](docs/production/SUPABASE_SETUP.md) and [admin authentication](docs/authentication/BACKEND_MEDIATED_PHASE2_SETUP.md)
- [Timeline](docs/timeline/EVENT_TIMELINE_SETUP.md) and [college payment handoff](docs/payment/COLLEGE_PAYMENT_INTEGRATION_GUIDE.md)
- [Private Drive storage](docs/storage/OPTIMIZED_UPLOAD_SETUP_GUIDE.md) and [confirmation relay](docs/email/EMAIL_RELAY_SETUP_GUIDE.md)
- [Deployment](docs/production/VERCEL_DEPLOYMENT_GUIDE.md) and [rollback](docs/production/DEPLOYMENT_ROLLBACK.md)

If public information is unavailable, check /api/health followed by /api/public/stats. A healthy process alone does not establish database access. Check backend keys and connectivity without lowering TLS. For an admin sign-in failure, verify the origin, cookie policy, active role and session SQL. For a missing PDF response, inspect the original immutable ID before taking further action. For uncertain email, check the receipt and keep the job on hold.
