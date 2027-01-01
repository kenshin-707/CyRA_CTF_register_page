# Phase 2 installation and verification

The matching frontend and Express build must be released together on the existing Vercel project. No second application, session service or scheduled worker is needed. This is a manual procedure for a future authorized window. No hosted changes were made during implementation.

## Prerequisites

Use the existing fresh project. Preserve the earlier [timeline setup](../timeline/EVENT_TIMELINE_SETUP.md). Check the installed schema and verify backups and restore access before making changes. Confirm there is one manually closed event with outgoing mail disabled. Confirm the new session tables, function and trigger do not already exist and review differences from the fresh baseline. Save current grants for rollback. Never paste session rows, passwords, keys or provider tokens into support tickets.

## Environment mapping

| Location | Required action |
|---|---|
| Backend and Vercel function only | Set `APP_ORIGIN` to the **exact** browser origin, including scheme and non-default port with no path or trailing slash. The origin must also be in `CORS_ORIGIN`. Use the canonical HTTPS site on Vercel. Use `http://127.0.0.1:5173` for loopback development. Use one host consistently. |
| Backend and Vercel function only | Set `ADMIN_SESSION_ENCRYPTION_KEY` to a new independent cryptographically random 32-byte value encoded as 64 hex characters. Generate into an approved secret manager. All instances serving this application must agree on the key. Never use the participant, Drive, service-role or anon keys. Changing the session key invalidates existing cookies. |
| Backend retained | `SUPABASE_URL` using HTTPS, `SUPABASE_ANON_KEY` for Auth, `SUPABASE_SERVICE_ROLE_KEY` for restricted backend access, `CYRA_SCHEMA_MODE=fresh`, `ALLOWED_ADMIN_ROLES`, `NODE_ENV`, `CORS_ORIGIN` and local `PORT=4000`. Keep the existing role set including reviewer if used. Set production mode for hosting. |
| Frontend | Keep `VITE_CYRA_SCHEMA_MODE=fresh`. Remove `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_API_BASE_URL` from future frontend and root build settings. They are unused. Never remove the server's Supabase settings. |
| Unchanged protected configuration | Keep `CREDENTIAL_ENCRYPTION_KEY`, its version and legacy keys, `PDF_STORAGE_BRIDGE_URL`, `PDF_DRIVE_ROOT_FOLDER_ID`, both PDF HMAC secrets, `UPLOAD_MAX_CONCURRENT_REQUESTS=10`, `REGISTRATION_BATCH_MODE=off` and `STORAGE_BRIDGE_ENABLED=false`. |
| Closed release | Use the [paused Gmail relay](../email/EMAIL_RELAY_SETUP_GUIDE.md). Keep public registration disabled and the scheduler uninstalled. |

Only example files were updated. Session configuration is checked when used. Missing configuration must leave administrator access unavailable. The public API can continue operating separately.

## Manual SQL Editor order

1. First check the baseline fresh installation using the existing verification procedure, **before** the grant cutover. Confirm `supabase/updates/0001_event_schedule.sql` was installed separately. Do not reapply the fresh schema, seed or timeline update to an existing installation.
2. Run [0002_admin_sessions.sql](../../supabase/updates/0002_admin_sessions.sql) once as database owner. This additive transaction creates the private session store and rate buckets, indexes, role-change revocation trigger and service-only function. It leaves the former browser grants intact for the compatibility window.
3. Configure the server-only settings and install the matching backend and client in the authorized release. Preserve `vercel.json`, `api/index.ts`, the same-origin API rewrite and private response headers. Confirm proxy forwarding of Cookie, Set-Cookie, Origin, X-Cyra-Admin and X-CSRF-Token. Clear old deployed client caches. Sign out old SDK clients and revoke outstanding legacy Auth sessions through the appropriate operator controls. Remove only the former project's SDK auth entry on administrator devices. Preserve participant recovery state and unrelated site data.
4. Verify the new portal and public pages first. Coordinate any other clients still using database grants. After all old clients have drained, run [0003_admin_cutover.sql](../../supabase/updates/0003_admin_cutover.sql) as a **separate** owner transaction. This removes direct access grants for the former browser roles and the old activation function. Its impact extends to any other client sharing those grants. Do not run it while older builds must work.
5. Run [0004_verify_admin_sessions.sql](../../supabase/updates/0004_verify_admin_sessions.sql) after cutover. All seven rows should be true. It reads catalog permissions and event locks without returning session data. The old fresh verification suite expects the former activation permission and is a pre-cutover baseline. Preserve that historical suite.

## Acceptance

Check `/k3nsh1n` in a clean browser, reload, use a second tab and sign out. Confirm the production cookie uses the host-only prefix and HttpOnly, Secure, SameSite=Lax and Path=/. Verify an inactive account cannot sign in, a reviewer cannot perform protected actions, and only super administrators manage the directory. Verify sidebar pages and API responses without issuing real credentials, changing payment state, uploading documents or starting email processing. Confirm no browser requests go directly to Supabase, Apps Script or Resend. Public registration must remain closed. If any check fails, pause and follow [rollback](BACKEND_MEDIATED_PHASE2_ROLLBACK.md).

For normal development after configuration, build the backend and start the compiled entry from `services/credential-service` with `NODE_ENV=development PORT=4000 node dist/index.js`. Start Vite from `apps/registration` with `npm run dev -- --host 127.0.0.1 --port 5173`. Use the same configured browser origin. These commands can use hosted services. For offline-only testing use the report's fixture commands instead.
