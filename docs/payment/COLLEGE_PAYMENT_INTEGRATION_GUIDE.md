# College payment gateway integration

## Current boundary

`/register/checkout` (redirected from legacy `/checkout`) is the in-memory final step of registration. All registration and payment public routes live under `/register/`.

| Canonical URL | Method(s) | Layer |
|---|---|---|
| `https://cyra-ctf.vercel.app/register` | `GET` | Frontend SPA |
| `https://cyra-ctf.vercel.app/register/checkout` | `GET` | Frontend SPA (legacy `/checkout` redirects here) |
| `https://cyra-ctf.vercel.app/register/payment/waiting` | `GET` | Frontend SPA |
| `https://cyra-ctf.vercel.app/register/payment/return` | `GET` | Frontend SPA |
| `https://cyra-ctf.vercel.app/register/payment/failed` | `GET` | Frontend SPA |
| `https://cyra-ctf.vercel.app/register/payment/cancelled` | `GET` | Frontend SPA |
| `https://cyra-ctf.vercel.app/register/success` | `GET` | Frontend SPA |
| `https://cyra-ctf.vercel.app/register/payment/initiate` | `POST` | Backend API (returns `503` while pending) |
| `https://cyra-ctf.vercel.app/register/payment/status` | `GET` | Backend API (`X-Pdf-Session` required, `no-store`) |
| `https://cyra-ctf.vercel.app/register/payment/callback` | `GET`, `HEAD`, `POST` | Backend API (exact preserved callback URL; `POST` returns `503` while pending) |

While bank integration is pending, clicking **Pay Now** calls `POST /register/payment/initiate`, receives `503 {"integration":"pending"}`, and displays `"Payment gateway integration is currently pending. Online payments will be available soon."` without creating unpaid completed orders or simulating payment success.

## Information required from the college

Obtain the test environment, identity and secret provisioning process, supported browser handoff, server order API, currency units and rounding, session expiry and retry rules, redirect contract, signed notification format, status lookup API, event identifiers, final capture definition and reconciliation procedures. Confirm which party hosts the payment page and whether a same-tab redirect is mandatory. Do not guess field names, algorithms or success codes.

## Future change points

| File and function | Future responsibility |
|---|---|
| apps/registration/src/services/collegePayment.ts · beginCollegePayment | Replace the message-only function with a typed client for the approved same-origin order endpoint. Use the server response to start the documented college handoff. Keep merchant secrets and provider signing on the server. |
| apps/registration/src/pages/CheckoutPage.tsx · CheckoutPage | Change the Pay Now handler to await the handoff, disable duplicate clicks, handle pending and errors and show the server amount before consent to any changed price. The current INR calculation is display-only. Never send the PDF through this function. |
| apps/registration/src/registration/PdfCheckout.tsx · PdfCheckout and start | Supply the validated registration and consent to the new order operation. Persist only the opaque recovery token under the existing recovery contract before leaving the page. Resume by status, retaining the File only in memory. Preserve Success and its one-time TXT download. Keep draft cancellation separate from paid-order recovery. |
| apps/registration/src/registration/RegistrationWizard.tsx · RegistrationWizard | Keep team and participant validation and the validated file in this component. Its reviewed draft is the only input to checkout. Revalidate on the server. |
| apps/registration/src/App.tsx · PublicExperience and registration/Readiness.tsx · useReadiness | Add /register/payment/callback only after the return contract is known. Use the return solely to resume an existing order through the backend. Strip transient provider parameters immediately. Never put participant data, secrets, credentials or recovery tokens in the URL. |
| services/credential-service/src/index.ts · createApp | Add only explicitly approved routes to the fresh allowlist. Install any required raw-body webhook verification before JSON parsing. Keep origin checks for browser actions and provider authentication for server notifications separate. Preserve request limits, no-store, rate controls and redacted errors. |
| services/credential-service/src/pdf/routes.ts · registration, createPdfRouter, lookup, summary | Reuse the strict registration schema. Add a separate server gateway module for provider-specific order creation, status and signature verification. Keep the existing status/upload/finish routes and authorization checks. Do not treat return parameters as evidence of capture. |
| services/credential-service/src/services/publicEvent.ts · load | The current public snapshot intentionally forces manual closure. Restore authoritative capacity and window reads only in a separate launch change. Never use a cached public snapshot as authority to accept an order. |
| apps/registration/src/registration/pdfFlow.ts · runPdfFlow | After handoff call the existing status-first flow with the existing token and in-memory File, without a payment argument. Its dormant pay action has no enabled backend route. Do not enable it as a shortcut. Keep bounded retries and status reconciliation. |
| services/credential-service/src/config/env.ts · loadEnv and services/credential-service/src/config/schema.ts | Validate future server-only settings against the actual contract. Keep fresh mode and the existing registration, mail and payment restrictions until reviewed. No new environment variables are required for this interface. |

## Settlement and document integrity

1. Implement an authenticated or capability-bound order request with idempotency on the server. Resolve the event, trusted storage target, schedule, team eligibility, consent, roster uniqueness and remaining capacity. Use the existing public.pdf_admit transaction in supabase/updates/0001_event_schedule.sql and the fresh schema as the starting point. Check any existing order matches the same draft before reusing it.
2. Load the server-calculated order amount. After applying supabase/updates/0007_registration_fee.sql, the database constrains the fee to ₹200 and stores INR totals. Convert units only according to the college specification. Never use a submitted total. Obtain approval for any future pricing or pending-order expiry schema changes.
3. Separate the browser return from the provider notification. A proposed server endpoint such as /api/payments/webhook is a design suggestion only. Verify the documented signature over the required bytes, freshness, merchant, order reference, amount, currency, final status and unique transaction identifiers. Use authenticated server-to-server lookup for ambiguous outcomes. Preserve duplicate and conflicting-event protection in public.pdf_record_payment in supabase/fresh/0001_cyra_schema.sql. Only an authenticated final capture can set paid_at. Pending and uncertain outcomes must resume the same order before considering another payment.
4. For in-page or popup handoff, retain the original tab and query backend status. A full page redirect destroys the File. On verified paid return, recover by opaque session or existing support process and request the original PDF only when needed. Preserve digest checks and immutable Drive bindings. Do not put documents or draft details in persistent browser storage. Any future cross-redirect document retention needs independent review.
5. Leave upload, writeBoundWithRecovery, reconcileStorage, finish, issueCredentials, pdf_transfer and pdf_finish unchanged unless the provider contract independently requires a reviewed change. The existing server gates uploads on payment, verifies storage and fences credential issuance and confirmation queue insertion. Never replay a lost plaintext credentials response.

## Acceptance before enabling payments

Use approved sandbox fixtures to test changed fees, closed windows, full capacity, duplicate clicks, repeated and delayed notifications, failed and cancelled attempts, wrong amount or currency, invalid signatures, lost returns and restart recovery. Verify a paid order cannot be charged twice. Check popup and full-redirect paths, lost files, no premature uploads, one-time credentials and queue idempotency. Review scripts/check_release.mjs and the current closed-release tests alongside any proposed new endpoint. Keep registration and outgoing mail separately controlled.

## College review while payment integration is pending

The public URL `https://cyra-ctf.vercel.app/register/checkout` (with legacy `/checkout` redirecting here) requires a completed, consented in-memory draft in that tab. Direct visits and reloads show a safe return link. `https://cyra-ctf.vercel.app/register/payment/callback` remains the exact preserved bank callback URL (`GET`/`HEAD` reachability `200`, `POST` closed `503` until bank specifications are configured).

For a supervised demonstration, use the existing scripts/check_pdf_selection.py browser fixture on an isolated development machine with Chromium, its matching driver, Python Selenium and the project dependencies. Run python3 -B scripts/check_pdf_selection.py from the root. The fixture creates synthetic PDFs, intercepts event and availability reads, and uses the actual wizard. Show a screen recording of the synthetic flow or pause the local test at the checkout assertion for a walkthrough. Do not deploy fixture code or send a production session. The three-person variant intentionally tests a changed fee. Use the four-person case for the ₹800 review. Pay Now only displays the pending notice.
