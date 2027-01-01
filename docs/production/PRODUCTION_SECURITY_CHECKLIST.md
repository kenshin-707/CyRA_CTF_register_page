# Release security gates

## Implemented locally

- Fresh-only schema mode and allowlisted API. Closed public status and unavailable checkout. No local gateway, browser settlement, initial order or manual payment endpoint.
- In-memory single PDF, one readable ID per member in order, 1–4 pages, MIME and strict byte limit below 3,000,000. Worker parsing and render checks run again on the server after verified payment.
- SHA-256, separate signing keys, signed receipts and response correlation. Two-minute per-instance health cache. Reserve and bind before write. Reconcile ambiguous results with the original ID. Retry only on bounded recoverable failures. Status polling stops after 40 pending polls. A missing original may require reselection.
- SQL transfer leases cap simultaneous uploads at ten. The server limits validation workers separately. pdf_finish commits one encrypted credential set and one leader confirmation. Plaintext is returned to the winning caller for one-time viewing and TXT download. Session storage holds the resume token. No persistent browser copy of the roster or PDF.
- Active Auth user and matching email required. Reviewer has no PDF admin access. Require password step-up for resume rotation and administrative finish, preserve auditing and restrict credential reveal and export.

## Required before any public launch

- [ ] Approve the real gateway contract. Validate provider identity and signed callbacks server-side, bind merchant reference, amount units, currency and final capture to the admitted roster. Use service-only pdf_admit and pdf_record_payment. Define durable reconciliation for duplicates, replay, conflicts, missed webhooks, refunds and late capture. Do not accept client claims.
- [ ] Define pending expiry, capacity and username release under lock only after definitive nonpayment. Check the 2,000 threshold, final whole team up to 2,003, ₹200 per member, closing time and event window. Paid users must always resume without a new charge.
- [ ] Verify redirect and lost-token recovery, secure token rotation and expiry, file reselection, stale permits, interrupted callbacks and lost credential responses. The in-memory generation guard is per process. SQL protects the committed set. Add a distributed claim if generation itself must execute exactly once. Use audited recovery after a lost winning response.
- [ ] Confirm private Drive access, signing key separation, receipt checks, admin step-up, export safety, queue backlog, worker identity and access denial using hosted Auth and role tests. Test actual end-to-end behavior only under separate authorization.
- [ ] Confirm hosting traces, worker and WASM loading, concurrency saturation, mobile memory, payload size, browser compatibility, distributed abuse limits, proxy trust, CSP, logging redaction and package advisories. Profile large chunks and dashboard order pagination under load.
- [ ] Obtain organizer approval for contacts, privacy request handling, retention and deletion of IDs, credentials, backups, logs and exports, legal exceptions and payment terms. No automatic deletion or retention period is promised.
- [ ] Review all pre-existing uncommitted work separately. Check the final release manifest excludes test tools, historical modules, secrets, SQL and backup evidence. Require explicit authorization for mail, deployment and public opening.
