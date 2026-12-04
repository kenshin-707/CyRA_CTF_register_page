# Security Architecture & Credential Export Guide

## 1. Zero-Trust Boundary Across Frontend, Vercel, Apps Script & Supabase

- **Unified Domain, Independent Experiences**:
  - Public `/` & `/register` load only public registration code and never link to `/k3nsh1n`.
  - `/k3nsh1n/*` loads lazily, carries `X-Robots-Tag: noindex, nofollow`, and verifies Supabase Auth + active `public.admin_users` roles on every API call.
- **Server-to-Server Auth to Google Apps Script (`appsScriptAuth.ts` ↔ `Authentication.gs`)**:
  - Browser clients NEVER communicate directly with Apps Script or Google Drive.
  - Every Vercel-to-Apps-Script POST request carries an `HMAC-SHA256` signature over `${timestamp}.${requestId}.${operation}.${payloadHash}` using `APPS_SCRIPT_SHARED_SECRET` stored exclusively in Vercel server env and Apps Script **Script Properties**.
  - Requests older than 300 seconds or reusing a previously seen `requestId` (tracked in `CacheService.getScriptCache()`) are rejected.
- **Private Google Drive Storage**:
  - Uploaded files are stored with `DriveApp.Access.PRIVATE` and `Permission.NONE`.
  - Public links and raw Drive URLs are never returned to browsers; admins view/download files strictly via `GET /api/admin/documents/:docId/content` (`requireAdmin`).
  - Replaced documents are preserved in `CyRA_CTF_2027/Archived_Documents/<TEAM>/` rather than permanently deleted.

---

## 2. File Validation & Payload Limits

- Participant College IDs allow `JPG`, `JPEG`, `PNG`, `WebP`. Payment proofs allow `JPG`, `JPEG`, `PNG`, `WebP`, and `PDF`.
- Both the Vercel backend and Apps Script validate MIME type, extension, binary magic-byte signatures, non-empty size, and configurable file-size ceilings (`APPS_SCRIPT_MAX_FILE_BYTES`, default `3.5 MB` raw binary so JSON+base64 fits cleanly under Vercel's `4.5 MB` request body limit).

---

## 3. Credential Encryption & Step-Up CSV Export

- Approved teams (`payment_status = 'approved'`, `registration_status = 'approved'`) receive 16-char CSPRNG passwords encrypted with **AES-256-GCM** (`CREDENTIAL_ENCRYPTION_KEY`) in `public.ctf_credentials`.
- `POST /api/credentials/export-csv` requires `super_admin`/`admin` JWT, step-up Supabase Auth password re-verification, an audit reason, and writes immutable entries to `credential_export_audit_logs` and `admin_audit_logs`.
