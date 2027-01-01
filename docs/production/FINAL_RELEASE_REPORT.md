# CyRA CTF 1.0 closed release review

**Decision — Ready for owner review of the closed release.** The npm remediation gate passed. Review the pre-existing working diff and approve remote actions separately. No release has been deployed. Registration, payment initiation and email delivery remain off. No hosted secret values were downloaded.

## Target and approval gates

The linked Vercel project cyra-ctf-register-page belongs to kenshins-projects-35804e0b on Hobby. Read-only metadata confirms Fluid Compute enabled, 300-second default, repository kenshin-707/CyRA_CTF_register_page on GitHub, production branch main and verified production alias https://cyra-ctf.vercel.app. Source branch migration/fresh-pdf-closed starts from local HEAD 02c2b0b. No remote branch changes or fetch were made. Recheck upstream divergence before integration.

Review the [deployment sequence](VERCEL_DEPLOYMENT_GUIDE.md), [environment checklist](VERCEL_ENV_CHECKLIST.md) and [rollback](DEPLOYMENT_ROLLBACK.md). A branch push may trigger Preview and merging into main can replace production. No commit, push, merge, hosted variable change, deployment, trigger installation or production replacement is authorized by this report.

## Earlier read-only hosted observations

These results predate the dependency update. The remediation pass used synthetic service fixtures and did not query hosted application state.

- Supabase configuration returned HTTP 200 in 1,731 ms. Registration closed, email paused, fee ₹200, teams 1–4, schedule dates present. Auth settings returned 200. Anonymous schema and event reads returned 401, consistent with the access cutover. The public site reads through the backend.
- Service metadata returned 200 in 1,085 ms and listed the checked admin session, registration, payment, PDF, inventory, availability, dashboard and queue functions. Unused inventory was exactly 100 for the configured target (316 ms). Mail summary was compatible with deferred and uncertain states, limit 95 and no queued, processing or deferred jobs (1,062 ms). No sensitive table data was retrieved. Metadata visibility does not prove every grant or RLS policy. The updated privilege checks ran on disposable PostgreSQL only. The hosted database owner can use the read-only checks in [database setup](SUPABASE_SETUP.md) to reconfirm.
- One signed Gmail health request succeeded with 95 remaining. The current local provider is apps_script. The database switch stayed off. No scheduler, queue processing or test sender was used against hosted services.
- PDF_UPLOAD_MODE was preallocated locally and remains unchanged. Four prior uploads with a reported mean of 4.692 s are historical evidence only. No fresh Drive operation, ID generation, consumption or PDF upload took place.
- No existing hosted environment values were assumed. The local backend uses local origins and has two EMAIL_DAILY_LIMIT assignments. Do not import these files. Configure the canonical origin and a single limit through a separate approval.

## Dependency remediation and final verification

The reviewed lockfiles initially contained 22 distinct npm advisory URLs across the three dependency trees. The counts below are affected package entries, including parents flagged through transitive dependencies. They overlap and should not be added together. No forced npm fixes or major upgrades beyond the affected lines were used.

| Installation | Previous full graph | Previous production only | Final full graph | Final production only |
|---|---:|---:|---:|---:|
| Root | 1 | 1 | 0 | 0 |
| Registration frontend | 12 | 6 | 0 | 0 |
| Credential backend | 7 | 1 | 0 | 0 |

| Dependency chain | Previous version | Selected fix and relevance |
|---|---|---|
| All three manifests → Zod | 3.25.76 | 4.6.7, above the 4.6.6 fix floor. Runtime request, response and configuration validation. The admin timeline error handler now reads issues. The signed storage envelope explicitly declares a string-keyed record. HMAC and receipt checks remain in place. |
| Frontend → react-router-dom → react-router | 6.30.6 | Both 7.18.8, above the 7.18.3 fix floor. Browser navigation, deep links, policies and admin access. React remains on 18. |
| Frontend → ExcelJS → unzipper and uuid | 4.4.0 → 0.10.14 and 8.3.2 | ExcelJS stays at 4.4.0. Scoped overrides use unzipper 0.12.5 and uuid 11.1.1. No spreadsheet imports or server-side archive reads are offered. The admin exporter handles generated data. The downgraded ExcelJS suggested by npm was rejected. |
| Frontend and backend → Vitest → mocker, tinypool and vite-node | 2.1.9, pool 1.1.1 | Vitest and mocker 4.1.12 cover the patched 4.x lines. The new graphs omit the affected pool and vite-node packages. These are test tooling, outside the deployed handler. |
| Frontend and Vitest → Vite → esbuild | 5.4.21 → 0.21.5 | Vite 6.4.6 replaces the affected 5.x build and dev server in both toolchains. Its esbuild is 0.25.12. The independent newer backend esbuild remains. No production dev server runs. |

The original major lines had no patched versions covering the reported ranges. The changes keep the existing React plugin, ExcelJS, PDFium, PDF parser, payment controls and storage architecture. Both direct and transitive versions are recorded in the three lockfiles. Protected-file hash checks covered the retained four UI files, PDF worker, both local environment files and the old Vercel environment file.

### Reproduction

1. Use Node 24 and clean npm ci installs including development packages at the root, apps/registration and services/credential-service. Run npm ls --all, npm ls --omit=dev --all, npm audit and npm audit --omit=dev per directory. No overrides were applied outside ExcelJS.
2. Run npm test, npm run lint, root tsc --noEmit, backend build and npm run build. The additional isolated ESLint 9 pass used a TypeScript parser and correctness rules. It reported an unused existing suppression at RegistrationWizard.tsx line 263. No tests were removed or disabled.
3. With disposable data, repeat scripts/test_fresh.py in normal and CYRA_OFFLINE_ADMIN=1 modes, plus check_pdf_selection.py, check_public_api.py, check_readiness.py and check_timeline.py under scripts. The additional three-member run used the standard ₹200 fixture. The existing dynamic fee case remains intact.
4. Run the local Vercel production build with isolated nonsecret settings, then run the artifact guard described below. The isolated emitted handler loaded the packaged worker and validated a synthetic four-page PDF. No upload was made. Ten emitted routes passed at 390 and 1366 px. An in-memory ExcelJS export and readback passed in Node and in the browser. The initial browser probe expected a default chunk export. After following the actual generated admin loader's module namespace, the same workbook assertion passed without changing the app.
5. Repeat dependency and file integrity checks immediately before release. A future advisory, failed deployment build or a change to the protected files requires new review.

## Local and synthetic verification

| Area | Result |
|---|---|
| Backup and secrets | Full owner-only external tar including Git, local files and uncommitted edits compared successfully and checksum verified. No files staged. No tracked ignored files. Candidate files and emitted static assets scanned for known local private values and common credential formats. This is a point-in-time check, not a full Git history audit. |
| Dependency installation | Clean npm ci for all three package roots and npm ls production dependency trees passed. Removed unused legacy @vercel/node development dependency. Upgraded Multer to 2.5.0 and retained raw multipart handling. |
| Tests | 44 backend and 26 frontend tests passed. TypeScript root and both project lint tasks passed. Separate isolated ESLint run on API, both source trees, shared code and scripts had zero errors and one existing hooks suppression warning. Repository lint scripts run TypeScript. |
| Disposable PostgreSQL | 33 bootstrap, five inventory, ten mail and seven session verification checks passed. Also tested role restrictions, concurrent admission, normalized duplicate rejection, capacity, capture mismatch, replay, permits, restart, encryption, one-time issuance and queue behavior. No hosted SQL applied. |
| Browser | Chromium desktop and mobile emulation passed. Generated Vercel static files exercised at 390 and 1366 px across ten routes with mocked data and local fallback routing. Refresh tested on register, checkout and refund policy. No unexpected console errors, broken same-origin route links, overflow or direct Supabase traffic observed. Offline external fonts were blocked. Unauthorized session 401 was expected. External links and physical devices were not tested. |
| Sessions and timeline | Two API instances, login and rejection, HttpOnly cookie isolation, CSRF, simultaneous refresh, idle expiry, revocation, role checks, 12 admin screens, two tabs and logout passed with fixtures. Timeline editor changes propagated across open pages in IST. Public status caching, single reads, outages, manual retry, readiness, independent username and email checks passed. Production cookie attributes require verification after promotion. |
| Registration and pricing | One through four members yielded ₹200, ₹400, ₹600 and ₹800. The regular three-person browser fixture also overrides the price to test dynamic totals. The normal ₹600 case passed separately. Homepage, Terms, Rules, FAQ, wizard and checkout use event pricing. Admin shows stored order totals. Database admission computes amounts and payment recording checks them. Confirmation is amount-neutral. Internal/external eligibility and gateway integration remain subject to production locks. |
| Protected checkout | Both themes, direct-load guard, consent, policy tabs, back, edit, cancellation, PDF retention and the Pay Now pending message passed. No active callback or browser settlement. See [college review](../payment/COLLEGE_PAYMENT_INTEGRATION_GUIDE.md). |
| PDF | Synthetic one-to-four-page tests, strict limit below 3,000,000 bytes, invalid inputs and five size fixtures passed. Private storage, signed receipts, HMAC, replay, SHA-256, duplicate handling, same-ID reconciliation, ten permits, standard fallback and inventory UI covered by local tests or source inspection. No prepayment transfer. |
| Mail | Actual script executed with fake MailApp. Leader-only confirmation, no password or attachment, quota deferral and recovery, persistent markers, duplicates, invalid authentication, timeout, receipt reconciliation, retries, simultaneous claims and paused behavior passed. |
| Build | Frontend, backend, release guards and local Vercel CLI 69.12.0 production build passed using synthetic settings and no production secrets. Emitted Node 24 function about 16 MiB on disk, duration 180 seconds, one API handler. Project setting Node 26 is overridden by the tested engines range. No extra scheduler or service. |
| Packaged smoke | Initial packaging omitted PDFium despite a successful build. Explicit package resolution fixed this. Compared the emitted binary with the installed one and successfully validated a synthetic four-page document using the isolated function. Local cold import plus first health response took 1,407 ms and the second health request 33 ms during concurrent local builds and tests. Admin without session returned 401. Inactive payment routes returned 404. CORS and no-store checks passed. These are local measurements only. |

After a local Vercel build, supply the absolute api/index.func directory as CYRA_VERIFY_FUNCTION_DIR to node scripts/check_release.mjs to repeat the artifact guard. The CLI packaging fixture used nonsecret project metadata, no signed-in account and the fresh frontend mode. It was not a cloud deployment. Static routes were checked locally and the actual rewrite configuration was inspected. Live routing, certificates, cold starts, cookie issuance and current remote environment bindings remain unverified.

## Remaining issues

1. All six npm checks reported zero advisories. npm still warns about deprecated inflight, glob and lodash.isequal packages in the ExcelJS dependency tree. Keep the spreadsheet path export-only and monitor upstream releases. Remove the nested overrides only after a compatible ExcelJS update and repeat the workbook tests. An npm result covers the resolved package graph, not a guarantee about prebundled vendor code. The browser consumes ExcelJS's prebuilt distribution, so transitive overrides alone do not rebuild its embedded dependencies.
2. Vite reported third-party annotation and large chunk warnings. ExcelJS now loads on demand. The emitted admin chunk is about 117 KiB, ExcelJS 918 KiB, initial app entry 578 KiB and PDF worker assets include a roughly 4.5 MiB static WASM download. This download is separate from API request limits. An earlier browser fixture server logged a broken pipe during navigation. The current browser assertions passed.
3. Automatic approval review blocked archiving RegistrationFileUpload.tsx, PaymentsModule.tsx, DocumentsModule.tsx and ReservationMonitor.tsx, citing risk to existing workflows. They remain unchanged by that attempt. The active admin payment and document routes use PdfOrders. Fresh mode excludes the old reservation monitor. Retain these files for review. No migration or recovery inventory was discarded.
4. Review Git history, effective environment configuration and deployment protection with the owner. The existing public alias is a confirmed target, not proof that these changes are live. No additional schema changes are required. Public opening, gateway implementation, sender activation and live transaction testing remain separate decisions.

## Archived outside the repository

Restricted operator archive entries relative to the original project follow. These include previously untracked items.

- `apps/registration/src/services/documentUploads.ts`
- `docs/RESEND_SETUP.md`
- `google-apps-script-batch`
- `google-apps-script-batch-recycling`
- `google-apps-script/Authentication.gs`
- `google-apps-script/BatchVault.gs`
- `google-apps-script/Code.gs`
- `google-apps-script/Configuration.gs`
- `google-apps-script/DriveService.gs`
- `google-apps-script/README.md`
- `google-apps-script/appsscript.json`
- `history`
- `performance-audit`
- `services/credential-service/src/batch`
- `services/credential-service/src/scripts/testAppsScript.ts`
- `services/credential-service/src/services/documentAdminService.ts`
- `services/credential-service/src/services/googleAppsScriptService.ts`
- `services/credential-service/src/storage/googleDriveService.ts`
- `supabase/functions/reservation-cleanup`
- `supabase/manual/reservation_cleanup_cron.sql`
- `supabase/tests/batch_upload.sql`
- `supabase/tests/recycling`

## Full Git review manifest

This includes pre-existing work. Untracked files are candidates only. Nothing has been staged.

### Untracked additions (100)

- `.vercelignore`
- `apps/registration/.env.example`
- `apps/registration/src/__tests__/publicApi.test.ts`
- `apps/registration/src/admin/modules/PdfOrders.tsx`
- `apps/registration/src/admin/modules/ReservationMonitor.tsx`
- `apps/registration/src/admin/services/adminHttp.ts`
- `apps/registration/src/lib/__tests__/imageOptimizer.test.ts`
- `apps/registration/src/lib/imageOptimizer.ts`
- `apps/registration/src/lib/schedule.ts`
- `apps/registration/src/pages/CheckoutPage.tsx`
- `apps/registration/src/pages/RefundPolicyPage.tsx`
- `apps/registration/src/registration/DocumentPreview.tsx`
- `apps/registration/src/registration/PdfCheckout.tsx`
- `apps/registration/src/registration/PdfReview.tsx`
- `apps/registration/src/registration/Readiness.tsx`
- `apps/registration/src/registration/TeamPdfCard.tsx`
- `apps/registration/src/registration/UsernameField.tsx`
- `apps/registration/src/registration/__tests__/pdfFlow.test.ts`
- `apps/registration/src/registration/checkTeamPdf.ts`
- `apps/registration/src/registration/pdfFlow.ts`
- `apps/registration/src/registration/pdfMode.ts`
- `apps/registration/src/registration/pdfPreview.worker.ts`
- `apps/registration/src/services/collegePayment.ts`
- `apps/registration/src/services/publicEvent.ts`
- `apps/registration/src/services/registrationTiming.ts`
- `docs/authentication/BACKEND_MEDIATED_PHASE2_ROLLBACK.md`
- `docs/authentication/BACKEND_MEDIATED_PHASE2_SECURITY.md`
- `docs/authentication/BACKEND_MEDIATED_PHASE2_SETUP.md`
- `docs/authentication/DEPLOYMENT_AND_CREDENTIAL_EXPORT.md`
- `docs/email/EMAIL_RELAY_SECURITY_REVIEW.md`
- `docs/email/EMAIL_RELAY_SETUP_GUIDE.md`
- `docs/payment/COLLEGE_PAYMENT_INTEGRATION_GUIDE.md`
- `docs/production/DEPLOYMENT_ROLLBACK.md`
- `docs/production/FINAL_RELEASE_REPORT.md`
- `docs/production/PRODUCTION_ROLLBACK_GUIDE.md`
- `docs/production/PRODUCTION_SECURITY_CHECKLIST.md`
- `docs/production/PRODUCTION_SETUP_GUIDE.md`
- `docs/production/SUPABASE_SETUP.md`
- `docs/production/VERCEL_DEPLOYMENT_GUIDE.md`
- `docs/production/VERCEL_ENV_CHECKLIST.md`
- `docs/storage/OPTIMIZED_UPLOAD_ROLLBACK.md`
- `docs/storage/OPTIMIZED_UPLOAD_SECURITY_REVIEW.md`
- `docs/storage/OPTIMIZED_UPLOAD_SETUP_GUIDE.md`
- `docs/timeline/EVENT_TIMELINE_SETUP.md`
- `google-apps-script/pdf-storage-bridge/Auth.gs`
- `google-apps-script/pdf-storage-bridge/Code.gs`
- `google-apps-script/pdf-storage-bridge/Drive.gs`
- `google-apps-script/pdf-storage-bridge/appsscript.json`
- `scripts/check_admin_api.py`
- `scripts/check_pdf_selection.py`
- `scripts/check_public_api.py`
- `scripts/check_readiness.py`
- `scripts/check_release.mjs`
- `scripts/check_timeline.py`
- `scripts/fresh_offline.cjs`
- `scripts/pdf_drive_fixture.mjs`
- `scripts/pdf_inventory.mjs`
- `scripts/reconcile_final_pdf.mjs`
- `scripts/test_fresh.py`
- `services/credential-service/.env.example`
- `services/credential-service/src/__tests__/confirmationRelay.test.ts`
- `services/credential-service/src/__tests__/eventSchedule.test.ts`
- `services/credential-service/src/__tests__/freshSchema.test.ts`
- `services/credential-service/src/__tests__/optimizedPdf.test.ts`
- `services/credential-service/src/__tests__/paidPdf.test.ts`
- `services/credential-service/src/__tests__/pdfBridge.test.ts`
- `services/credential-service/src/__tests__/pdfFixture.ts`
- `services/credential-service/src/__tests__/pdfStreams.test.ts`
- `services/credential-service/src/__tests__/publicEvent.test.ts`
- `services/credential-service/src/config/schema.ts`
- `services/credential-service/src/email/relay.ts`
- `services/credential-service/src/lib/registrationTiming.ts`
- `services/credential-service/src/lib/schedule.ts`
- `services/credential-service/src/pdf/inspect.ts`
- `services/credential-service/src/pdf/routes.ts`
- `services/credential-service/src/pdf/storage.ts`
- `services/credential-service/src/pdf/validate.ts`
- `services/credential-service/src/services/publicEvent.ts`
- `services/credential-service/src/storage/bridge.ts`
- `services/credential-service/src/uploads/provider.ts`
- `shared/pdf/backend.mjs`
- `shared/pdf/browser.mjs`
- `shared/pdf/parse.mjs`
- `supabase/fresh/0001_cyra_schema.sql`
- `supabase/fresh/0002_event_config.sql`
- `supabase/fresh/0003_admin_setup.sql`
- `supabase/fresh/0004_verify_installation.sql`
- `supabase/migrations/0014_registration_pipeline.sql`
- `supabase/migrations/0015_batch_upload_integration.sql`
- `supabase/migrations/0016_reservation_recycling.sql`
- `supabase/tests/registration_pipeline.sql`
- `supabase/updates/0001_event_schedule.sql`
- `supabase/updates/0002_admin_sessions.sql`
- `supabase/updates/0003_admin_cutover.sql`
- `supabase/updates/0004_verify_admin_sessions.sql`
- `supabase/updates/0005_pdf_inventory.sql`
- `supabase/updates/0006_verify_pdf_inventory.sql`
- `supabase/updates/0007_registration_fee.sql`
- `supabase/updates/0008_confirmation_relay.sql`
- `supabase/updates/0009_verify_confirmation_relay.sql`

### Modified (72)

- `.env.example`
- `.gitignore`
- `README.md`
- `api/index.ts`
- `apps/registration/index.html`
- `apps/registration/package-lock.json`
- `apps/registration/package.json`
- `apps/registration/src/App.tsx`
- `apps/registration/src/__tests__/homeNavigationAndStatus.test.ts`
- `apps/registration/src/admin/AdminPortalApp.tsx`
- `apps/registration/src/admin/components/AdminShell.tsx`
- `apps/registration/src/admin/components/LoginPage.tsx`
- `apps/registration/src/admin/components/TeamDetailModal.tsx`
- `apps/registration/src/admin/modules/AdminSettingsModule.tsx`
- `apps/registration/src/admin/modules/CategoryTeamsModule.tsx`
- `apps/registration/src/admin/modules/CredentialExportModule.tsx`
- `apps/registration/src/admin/modules/CredentialsModule.tsx`
- `apps/registration/src/admin/modules/EmailDeliveryModule.tsx`
- `apps/registration/src/admin/modules/EventConfigModule.tsx`
- `apps/registration/src/admin/modules/OverviewModule.tsx`
- `apps/registration/src/admin/modules/PaymentsModule.tsx`
- `apps/registration/src/admin/modules/RegistrationsModule.tsx`
- `apps/registration/src/admin/modules/TimelineConfigModule.tsx`
- `apps/registration/src/admin/services/adminService.ts`
- `apps/registration/src/components/CalligraphyLoader.tsx`
- `apps/registration/src/components/Footer.tsx`
- `apps/registration/src/components/Navbar.tsx`
- `apps/registration/src/components/RegistrationFileUpload.tsx`
- `apps/registration/src/components/smoothui/SmoothRegistrationMotion.tsx`
- `apps/registration/src/hooks/useEventConfig.ts`
- `apps/registration/src/hooks/usePublicStats.ts`
- `apps/registration/src/pages/PrivacyPage.tsx`
- `apps/registration/src/pages/RegisterPage.tsx`
- `apps/registration/src/pages/RulesPage.tsx`
- `apps/registration/src/pages/TermsPage.tsx`
- `apps/registration/src/registration/RegistrationWizard.tsx`
- `apps/registration/src/registration/__tests__/validation.test.ts`
- `apps/registration/src/sections/AboutSection.tsx`
- `apps/registration/src/sections/HeroSection.tsx`
- `apps/registration/src/sections/LogisticsSection.tsx`
- `apps/registration/src/sections/TimelineSection.tsx`
- `apps/registration/src/services/registrationService.ts`
- `apps/registration/vite.config.ts`
- `google-apps-script/email-relay/Code.gs`
- `google-apps-script/email-relay/appsscript.json`
- `package-lock.json`
- `package.json`
- `services/credential-service/package-lock.json`
- `services/credential-service/package.json`
- `services/credential-service/src/__tests__/registrationHardening.test.ts`
- `services/credential-service/src/__tests__/timelineConfig.test.ts`
- `services/credential-service/src/config/env.ts`
- `services/credential-service/src/config/supabase.ts`
- `services/credential-service/src/email/templates.ts`
- `services/credential-service/src/index.ts`
- `services/credential-service/src/lib/timelineConfig.ts`
- `services/credential-service/src/routes/admin.ts`
- `services/credential-service/src/routes/credentials.ts`
- `services/credential-service/src/routes/emails.ts`
- `services/credential-service/src/routes/public.ts`
- `services/credential-service/src/security/audit.ts`
- `services/credential-service/src/security/auth.ts`
- `services/credential-service/src/services/adminReviewService.ts`
- `services/credential-service/src/services/credentialService.ts`
- `services/credential-service/src/services/emailQueueService.ts`
- `services/credential-service/src/services/registrationService.ts`
- `services/credential-service/tsconfig.json`
- `shared/constants.ts`
- `shared/types.ts`
- `shared/validation.ts`
- `tsconfig.json`
- `vercel.json`

### Removed or moved from original tracked paths (20)

- `apps/registration/src/lib/supabase.ts`
- `docs/DEPLOYMENT_AND_CREDENTIAL_EXPORT.md`
- `docs/RESEND_SETUP.md`
- `docs/SUPABASE_SETUP.md`
- `google-apps-script/Authentication.gs`
- `google-apps-script/Code.gs`
- `google-apps-script/Configuration.gs`
- `google-apps-script/DriveService.gs`
- `google-apps-script/README.md`
- `google-apps-script/appsscript.json`
- `services/credential-service/src/__tests__/appsScriptBridge.test.ts`
- `services/credential-service/src/__tests__/emailQueue.test.ts`
- `services/credential-service/src/__tests__/googleDrive.test.ts`
- `services/credential-service/src/__tests__/templates.test.ts`
- `services/credential-service/src/__tests__/twoStageClosureAndTeamAdmin.test.ts`
- `services/credential-service/src/email/resendClient.ts`
- `services/credential-service/src/scripts/testAppsScript.ts`
- `services/credential-service/src/services/documentAdminService.ts`
- `services/credential-service/src/services/googleAppsScriptService.ts`
- `services/credential-service/src/storage/googleDriveService.ts`
