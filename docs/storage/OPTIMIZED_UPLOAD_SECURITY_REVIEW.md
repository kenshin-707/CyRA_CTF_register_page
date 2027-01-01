# Optimized upload security review

## Trust and authorization

Public clients retain the existing same-origin PDF session API. Browser data cannot choose an inventory target, Drive ID, provider, digest, settlement status or credential key. The server resolves the immutable target and checks verified payment before multipart processing. The SQL transaction repeats the paid and incomplete checks. No new payment or registration route exists.

The admin inventory action shares the protected PDF endpoint, active admin or super_admin check, session, CSRF, origin, rate controls and no-store headers. It returns only count, low-stock flag and selected mode. Reviewer access was rejected offline. Provisioning is a separate operator CLI and owner-only import. No browser provisioning control, batch secret or public database proxy was added.

The private inventory has RLS, restricted schema access and no direct table grants for browser or service roles. Security-definer routines use qualified names and a fixed search path. The service can count and allocate through explicit functions. The owner-only importer rejects previously bound IDs and duplicate primary keys. Consumed entries retain timestamps permanently. A database owner can still tamper with state, so restrict access and preserve backups.

## Integrity and recovery

- Original MIME and strictly less than 3,000,000 byte checks, parser, rendering worker, active-content rejection and one-page-per-member validation remain server-side. The bridge checks signed page attestation, canonical base64, header, size and digest. It trusts the server for structural parsing.
- The existing timestamp, nonce, request ID, canonical HMAC and locked replay protection apply to the new operations. The provisioning operation uses the admin key. Upload uses the upload key, a separate admin challenge proof and URL hash. Only the signed, correlated response or verified metadata can advance storage. Changing the admin secret incorrectly can leave a created but unconfirmed file. Preserve its ID.
- Root ownership, private sharing, expected parent, folder capability, file name, MIME, fingerprint, size and SHA-256 remain mandatory. Never resolve by filename. A repeated create cannot overwrite the original. A thrown create can trigger metadata lookup of the exact ID only. A missing checksum or mismatched identity blocks acceptance.
- One transaction locks the order, obtains an existing global permit and binds the chosen ID. A failed bind rolls back inventory consumption. The ceiling remains ten and the existing eight-minute leases survive server restarts. A busy or malformed grant cannot trigger allocation. Only a successful grant explicitly indicating no stock and no binding permits per-order reserve and bind.
- A 30-second issuance claim reduces cross-instance duplicate generation in optimized mode. The original locked pdf_finish transaction remains authoritative for a single committed credential set, one-time response, one confirmation queue row and history. A crashed worker can leave uncommitted candidates and a temporary lease. A lost plaintext response cannot be replayed. Use the existing audited administrator recovery procedure, never regenerate or resend passwords.

## Limits and remaining risks

Production verification is outstanding for Google ID validity, concurrent creates, checksum availability, provider quotas, redirect reliability, cold starts and actual Vercel request and duration limits. The VM uses in-memory Drive semantics. An authenticated metadata check does not prove a native Google failure stage. Retain manual supervision of low inventory and mismatches. No secrets, IDs or documents belong in logs. Exclude benchmark inventories and batch imports from Git and deployment artifacts. Validate TLS normally. No scheduled cleanup, automatic refund, payment bypass or mail worker is part of this change.
