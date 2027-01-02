# Vercel closed-release deployment

## Verified target

The linked project is cyra-ctf-register-page under kenshins-projects-35804e0b. Its GitHub integration points to kenshin-707/CyRA_CTF_register_page. The production branch is main. The prepared source branch is migration/fresh-pdf-closed. The canonical alias https://cyra-ctf.vercel.app is verified and already assigned to production. These are target URLs. The new release has not been promoted or smoke-tested there.

| Purpose | Target |
|---|---|
| Homepage | https://cyra-ctf.vercel.app/ |
| Registration wizard | https://cyra-ctf.vercel.app/register |
| Protected checkout (legacy `/checkout` redirects here) | https://cyra-ctf.vercel.app/register/checkout |
| Payment waiting / return / failed / cancelled / success | https://cyra-ctf.vercel.app/register/payment/{waiting,return,failed,cancelled} and /register/success |
| Backend payment initiate (`POST`) | https://cyra-ctf.vercel.app/register/payment/initiate |
| Backend payment status (`GET`) | https://cyra-ctf.vercel.app/register/payment/status |
| Backend payment callback (`GET`/`HEAD`/`POST`, pending) | https://cyra-ctf.vercel.app/register/payment/callback |
| Admin login | https://cyra-ctf.vercel.app/k3nsh1n |
| Backend health | https://cyra-ctf.vercel.app/api/health |
| Public event and timeline | https://cyra-ctf.vercel.app/api/public/stats and https://cyra-ctf.vercel.app/api/public/timeline |
| Refund, privacy and terms | https://cyra-ctf.vercel.app/refund-policy, https://cyra-ctf.vercel.app/privacy and https://cyra-ctf.vercel.app/terms |
| EMAIL_WORKER_URL in the email script only | https://cyra-ctf.vercel.app/api/emails/tick |

Do not call the scheduler or install a trigger. The checkout needs a reviewed in-memory draft. See [college review](../payment/COLLEGE_PAYMENT_INTEGRATION_GUIDE.md) for an isolated walkthrough.

## Platform requirements

- Keep the root at the repository root and the Vite framework preset. vercel.json installs all three lockfiles with npm ci including build tools. The frontend output is apps/registration/dist. One api/index.ts Node function runs Express. Do not set a separate frontend root.
- The dashboard selected Node 26.x during inspection. The root engines range selects the tested 24.x build, which [Vercel supports and prioritizes over the dashboard default](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions). Check the generated function runtime before promotion.
- Read-only project and team metadata confirmed Hobby with Fluid Compute enabled. The requested 180 seconds fits the [300-second Hobby Fluid limit](https://vercel.com/docs/functions/configuring-functions/duration). A different plan or disabled Fluid setting requires reassessment.
- The [default 4.5 MB body limit and 250 MB uncompressed function limit](https://vercel.com/docs/functions/limitations) allow a single raw multipart PDF strictly under 3,000,000 bytes with normal headers. The handler disables body parsing and passes the request stream to Multer. The admin PDF response is binary. Base64 conversion is internal to the backend-to-bridge call. Keep PDFium and shared worker modules in the function. Test the actual emitted function, including a binary comparison and a synthetic PDF, before approving artifacts.
- API rewrites must precede the SPA fallback. The handler reconstructs the API path. Admin URLs carry noindex and APIs use no-store. A route name alone provides no authorization. Keep HTTPS, same-origin requests, role checks, secure cookies and CSRF enforcement.

## Approval and release order

1. Confirm the [final report](FINAL_RELEASE_REPORT.md), [rollback target](DEPLOYMENT_ROLLBACK.md), [environment checklist](VERCEL_ENV_CHECKLIST.md) and the specific Git changes. Obtain explicit approval for each remote action before proceeding. A [GitHub push can automatically trigger deployment](https://vercel.com/docs/git/vercel-for-github), including preview builds. Check preview isolation first.
2. With approval, stage reviewed paths individually from the manifest. Recheck the staged diff, secret scan, whitespace, locks and tests. Commit on migration/fresh-pdf-closed. Fetch and compare with origin/main before integration. Never force push or discard uncommitted changes.
3. With separate approval, privately reconcile Production variables with the verified local configuration. Keep the database and delivery switches off. Do not share production secrets with preview deployments. If a safe preview cannot be built, pause before pushing. Do not connect a preview to live payment processing or weaken origin checks.
4. With preview approval, push the branch to origin and review the Git diff against main. Obtain explicit merge and production replacement approval. Use a reviewed pull request into main and the existing automatic Git integration for a single production deployment. Do not also run a manual production deployment. Keep all SQL, Apps Script versions, storage stock and triggers unchanged.
5. Before signing off, check the completed production build, commit, alias, serverless packaging, canonical HTTPS and headers. Directly load and refresh each public page, check the closed message and ₹200 fee, and verify the pending callback has no settlement handler. Verify API health, public stats, timeline and denied anonymous admin access. Inspect browser networks for localhost, secrets or direct Supabase calls. Test light and dark layouts on mobile and desktop.
6. Coordinate authorized admin sign-in separately if needed. Inspect HttpOnly, Secure, SameSite, Path and CSRF protections, then expiry and revocation. Check signed relay health with delivery paused and a separately authorized storage health check. Never use a registration, payment, credential reveal, real PDF transfer or queue run as a deployment smoke test. If a gate fails, follow the rollback guide.
