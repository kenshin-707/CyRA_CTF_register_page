# Optimized PDF upload setup

All hosted steps require a separate authorized change window. Nothing here opens registration or enables settlement or delivery. Keep PDF_UPLOAD_MODE unset until the final step. Run commands from ~/Projects/registration_site with the existing dependencies installed. Use private operator shells without tracing, dotenv auto-loading, TLS overrides or secret output.

## 1. Reconcile the historical benchmark separately

Build the backend with `npm --prefix services/credential-service run build`. Run `node scripts/reconcile_final_pdf.mjs` for the offline inventory check. Retain the sibling experimental project and .local-backups/optimized-matrix unchanged. This checks the saved target, final ID allocation, identity, size, digest, earlier timing records and batch consistency. It cannot prove storage.

Only after separate permission for a signed health and metadata read, inject BENCH_PDF_STORAGE_BRIDGE_URL, BENCH_PDF_DRIVE_ROOT_FOLDER_ID, BENCH_PDF_STORAGE_UPLOAD_HMAC_SECRET and BENCH_PDF_STORAGE_ADMIN_HMAC_SECRET from the original benchmark secrets. Never substitute a different deployment or move the file. Run once:

```sh
PDF_OPERATOR_APPROVAL=inspect-final-only node scripts/reconcile_final_pdf.mjs --inspect-final
```

The utility refuses a target mismatch and only calls inspect, including its cold health probe. The bridge records normal replay protection entries. No document content, reservation, database or upload request is made. Exit 0 with the verified message means the private metadata matched. Exit 2 means the ID was reported absent. Exit 1 means unresolved. Preserve evidence in every case. Never rerun the matrix to repair this observation.

## 2. Database

1. Confirm a restorable backup, the fresh schema, timeline and session cutover updates 0001–0003, and all seven results from supabase/updates/0004_verify_admin_sessions.sql. Keep registration and outgoing email off. Review existing uncertain orders privately. Do not reapply fresh installation files.
2. As the database owner run [0005_pdf_inventory.sql](../../supabase/updates/0005_pdf_inventory.sql) once in SQL Editor. This assumes the original fresh pdf_transfer, pdf_bind_storage, pdf_reconcile_storage and pdf_finish. Stop on naming conflicts. Do not run the experimental schema.
3. Run [0006_verify_pdf_inventory.sql](../../supabase/updates/0006_verify_pdf_inventory.sql) read-only. Require all five checks true and rerun 0004. No application role needs direct inventory privileges. The initial inventory is empty.

## 3. Single existing Apps Script bridge

1. Record the current version, project owner and deployment identity securely. Compare the hosted source with its backup. Use the existing PDF-only CyRA_Storage_Bridge, never the legacy batch project.
2. Apply the reviewed Code.gs and Drive.gs in google-apps-script/pdf-storage-bridge/. Retain matching Auth.gs and appsscript.json. Confirm Drive v3 advanced service, V8 and the owner’s Drive authorization. Preserve all replay properties. Keep the unshared, owner-controlled My Drive root and existing /exec destination.
3. Keep these settings paired. The two HMAC secrets must be independent 64-character lowercase hex strings and separate from the session and credential keys.

| Script property | Server or operator variable |
|---|---|
| STORAGE_BRIDGE_URL | PDF_STORAGE_BRIDGE_URL |
| GOOGLE_DRIVE_ROOT_FOLDER_ID | PDF_DRIVE_ROOT_FOLDER_ID |
| STORAGE_UPLOAD_HMAC_SECRET | PDF_STORAGE_UPLOAD_HMAC_SECRET |
| STORAGE_ADMIN_HMAC_SECRET | PDF_STORAGE_ADMIN_HMAC_SECRET |

4. In Deploy → Manage deployments select the existing web app, Edit → New version → Deploy. Preserve the current execution identity and signed POST access configuration. Reconfirm the exact URL. Stop if it changed. The service target depends on URL and root. The baseline pdfHealth response remains compatible with the old client and does not itself prove the extension is installed.

## 4. Provision stock manually

Only after permission for a health request, Drive ID generation and owner SQL import, inject the four server variables in the table using an operator secret manager. Use the production target for this step, never the BENCH_ namespace. Do not run with VERCEL set. Verify the intended target before starting. Use a single operator per batch.

```sh
umask 077
PDF_OPERATOR_APPROVAL=provision-100 node scripts/pdf_inventory.mjs --provision 100
```

For a smaller batch change both occurrences of 100 to the same number from 1 to 100. The CLI verifies both keys with health, authenticates provisionPdfIds with the admin key, validates the signed response and creates a restricted import.sql in a new subdirectory of .local-backups/drive-batches/. It never connects to Supabase. If uncertain, stop and inspect the private batch history. There is no auto-retry.

As owner review and run only that new import.sql in the matching SQL Editor. Protect SQL history and never paste the IDs into support logs. Require the expected count and rerun 0006. Reimports should fail. Preserve each batch privately. Do not use test IDs or manually assign IDs to orders.

## 5. Application and activation

1. Keep CYRA_SCHEMA_MODE=fresh, VITE_CYRA_SCHEMA_MODE=fresh, UPLOAD_MAX_CONCURRENT_REQUESTS=10, REGISTRATION_BATCH_MODE=off and STORAGE_BRIDGE_ENABLED=false. Preserve backend Supabase keys, APP_ORIGIN, CORS_ORIGIN, ADMIN_SESSION_ENCRYPTION_KEY, credential keys and versions, and the four PDF settings. No new browser variables. Keep mail and queue credentials unset and all launch locks in force.
2. Release matching frontend and API together only under separate authorization, initially with PDF_UPLOAD_MODE absent. Confirm the platform accepts the 180-second function configuration, supports the current raw multipart route and packages PDFium. Test a near-limit request in an approved isolated environment before activation. Confirm the existing same-origin cookies and admin CSRF headers survive routing.
3. As admin or super_admin open /k3nsh1n → Payments or Documents → Check unused Drive IDs. Confirm the count for the configured target. The warning appears at 20 or fewer. Repeat the check after imports. No polling or background worker exists.
4. Require separately authorized evidence of private create, signed receipt, same-ID recovery, serverless budgets and production-side access before enabling. Do not fabricate a paid order or enable checkout to test storage. If the gateway is unavailable, keep public registration closed.
5. Only after sign-off set **PDF_UPLOAD_MODE=preallocated** on backend instances and roll out consistently. Verify the admin count shows Optimized and the target is unchanged. Check that the next legitimately authorized upload decrements stock once. With empty stock a new order can use per-order allocation. A missing migration or invalid response fails closed. Monitor exhaustion, receipt failures and pending recovery. Follow [rollback](OPTIMIZED_UPLOAD_ROLLBACK.md) on any anomaly.
