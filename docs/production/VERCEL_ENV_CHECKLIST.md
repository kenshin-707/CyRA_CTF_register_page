# Vercel environment checklist

Use Production scope on the existing cyra-ctf-register-page project only after approval. Compare names and ownership privately. No hosted secret values were pulled. Do not import .env.vercel, overwrite local files, copy privileged keys into Preview, or use a localhost origin. Keep the development and production configuration separate.

| Name | Production requirement |
|---|---|
| VITE_CYRA_SCHEMA_MODE | Only browser build setting. Select fresh. |
| CYRA_SCHEMA_MODE | Fresh backend schema only. |
| APP_ORIGIN | Exact HTTPS origin https://cyra-ctf.vercel.app without a trailing slash. |
| CORS_ORIGIN | Same canonical origin only. Used by Express and PDF origin checks. |
| SUPABASE_URL | Verified fresh project's HTTPS API origin. |
| SUPABASE_ANON_KEY | Matching backend Auth client key. |
| CYRA_FRESH_SERVICE_ROLE_KEY | Production-only sensitive copy of local SUPABASE_SERVICE_ROLE_KEY. The older hosted SUPABASE_SERVICE_ROLE_KEY stays unused for rollback. Preview receives only VITE_CYRA_SCHEMA_MODE and the backend refuses Preview requests. |
| ADMIN_SESSION_ENCRYPTION_KEY | Existing independent 32-byte hexadecimal session encryption key. |
| CREDENTIAL_ENCRYPTION_KEY | Existing active 32-byte hexadecimal credential encryption key. Never regenerate during deployment. |
| CREDENTIAL_ENCRYPTION_KEY_VERSION | Preserve the active key's current version exactly. |
| CREDENTIAL_ENCRYPTION_LEGACY_KEYS | Optional existing version-to-hex JSON map. Retain all required historic versions and never shadow the active version. |
| ALLOWED_ADMIN_ROLES | Preserve existing role policy. Backend role checks still apply per route. |
| PDF_STORAGE_BRIDGE_URL | Verified production PDF web app /exec endpoint. Keep paired with the current inventory. |
| PDF_DRIVE_ROOT_FOLDER_ID | Existing private production root. |
| PDF_STORAGE_UPLOAD_HMAC_SECRET | Matching lowercase 64-hex upload signing key. |
| PDF_STORAGE_ADMIN_HMAC_SECRET | Independent matching lowercase 64-hex admin signing key. |
| PDF_UPLOAD_MODE | Preserve preallocated mode, as configured locally. Resolve any hosted mismatch with the owner before promotion. |
| UPLOAD_MAX_CONCURRENT_REQUESTS | Ten, never higher. |
| STORAGE_BRIDGE_ENABLED | Legacy flag must remain false. |
| REGISTRATION_BATCH_MODE | Legacy mode must remain off. |
| EMAIL_PROVIDER | Preserve apps_script. The database delivery switch stays off. |
| EMAIL_APPS_SCRIPT_URL | Separate verified Gmail relay /exec endpoint. |
| EMAIL_APPS_SCRIPT_SHARED_SECRET | Relay-only lowercase 64-hex signing key independent of storage and application keys. |
| EMAIL_DAILY_LIMIT | Set 95 once. Local backend has duplicate assignments. Last effective value is 95. |
| QUEUE_WORKER_SECRET | Independent 64-hex token matching the scheduler property. Keep scheduling disabled. |

Vercel supplies VERCEL and production NODE_ENV. PORT is for local standalone development. Leave REGISTRATION_DIAGNOSTICS unset. No frontend provider keys, payment credentials, API base override, Resend variables, test flags or storage recycling variables are required.

The scheduler's EMAIL_WORKER_URL is an Apps Script property, not a Vercel variable. Its confirmed endpoint is https://cyra-ctf.vercel.app/api/emails/tick. Do not invoke it or install a trigger for this release. Review the [mail guide](../email/EMAIL_RELAY_SETUP_GUIDE.md) only for a separate authorized commissioning.
