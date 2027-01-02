# Canonical Registration & Payment Routing

All public registration and payment endpoints are organized under `/register/`.

## Frontend Routes (SPA)

| Route | Purpose | Direct navigation guard |
|---|---|---|
| `GET /register` | Team registration wizard & PDF selection | Controlled by admin toggle, deadlines, and 2,000-participant capacity |
| `GET /register/checkout` | Final registration preview, ₹200/participant summary, consent, and `Pay Now` | Requires an active in-memory reviewed draft |
| `GET /checkout` | Backward-compatibility redirect (`replace`) to `/register/checkout` | Redirects only |
| `GET /register/payment/waiting` | Waiting for Payment Confirmation UI (separate-tab bank handoff + backoff polling) | Requires an active payment session; never confirms payment |
| `GET /register/payment/return` | Browser return landing page after visiting the external bank portal | Never accepts success query params; instructs user to return to original tab |
| `GET /register/payment/failed` | Failed payment state with retry/cancel controls | Requires a failed session state |
| `GET /register/payment/cancelled` | Cancelled payment notice with Start Fresh link | Clears temporary session data |
| `GET /register/success` | One-time team + individual credentials display & TXT download | Requires backend-verified completion; never exposes credentials via URL |

## Backend API Endpoints (Vercel rewrites precede SPA fallback)

| Endpoint | HTTP Method(s) | Purpose | Current state |
|---|---|---|---|
| `https://cyra-ctf.vercel.app/register/payment/initiate` | `POST` | Validates draft, creates pending order, returns opaque payment ref & bank redirect URL | Returns `503 {"integration":"pending"}` until bank integration is configured |
| `https://cyra-ctf.vercel.app/register/payment/status` | `GET` | Reconciles and returns order status via `X-Pdf-Session` header (never returns credentials) | Active read-only status endpoint (`no-store`) |
| `https://cyra-ctf.vercel.app/register/payment/callback` | `GET`, `HEAD`, `POST` | Reachability check (`GET`/`HEAD` -> `200`) and bank webhook verification (`POST`) | Closed adapter: `GET`/`HEAD` return `200 {"reachable":true,"integration":"pending"}`; `POST` discards up to 64 KiB and returns `503 {"integration":"pending"}` |

## Security & Headers

- All three backend endpoints are rewritten to `api/index.ts` in `vercel.json` **before** the SPA fallback, carry `Cache-Control: no-store`, and match the local Vite proxy in `apps/registration/vite.config.ts`.
- Never place participant data, credentials, recovery tokens, or `X-Pdf-Session` in URL query parameters.
- Callback payloads are discarded without logging or database writes while `PAYMENT_VERIFICATION_MODE=disabled`.
- Direct navigation or page refresh cannot confirm payment, complete registration, or display credentials.
- Unrelated `/api/*` and `/k3nsh1n/*` admin routes remain unchanged.

## Verification

- Run `npm --prefix services/credential-service test && npm --prefix services/credential-service run build`.
- Run `npm --prefix apps/registration test && VITE_CYRA_SCHEMA_MODE=fresh npm --prefix apps/registration run build && npm --prefix apps/registration run lint`.
- Use an empty `GET` to `/register/payment/callback` to confirm `200 {"reachable":true,"integration":"pending"}` and an empty `POST` to confirm `503` (never send live bank or personal data while integration is pending).
