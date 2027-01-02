# College callback availability

Give the college https://cyra-ctf.vercel.app/register/payment/callback for **reachability checks only**. Do not send financial or personal data. The bank integration is pending.

- GET returns HTTP 200 with `{"reachable":true,"integration":"pending"}`. HEAD omits the body. Neither proves that a transaction exists.
- POST returns HTTP 503 with `{"integration":"pending"}`, including for malformed JSON or a claimed success. The adapter counts and discards bytes. The temporary 64 KiB limit returns 413 above the limit. Hosting infrastructure may reject requests earlier. Other methods return 405 when they reach the adapter.
- Responses use no-store. No participant or administrator session is needed. Never include confidential information in a URL. Infrastructure may log request URLs. The application does not log or persist callback content.

The first rewrite in vercel.json sends the public path to the existing api/index.ts function. It normalizes the route to the Express listener in services/credential-service/src/index.ts before JSON parsing or auth. The pending handler lives in services/credential-service/src/payment/collegeGateway.ts. Development uses the matching Vite proxy. No new environment variables, migrations or jobs are needed.

Use an empty GET to inspect status, content type and cache headers. In an approved test window, POST an empty body and confirm 503. Never use actual bank data. Run scripts/check_release.mjs after the frontend and backend builds with the offline guard. Repeat the callback checks after every routing change.

The synthetic [checkout preview](https://cyra-ctf.vercel.app/checkout/preview) has no order, file or payment capability. Normal /checkout still requires an in-memory reviewed draft. Leave registration, payments, and email dispatch closed. See [bank requirements](BANK_INTEGRATION_REQUIREMENTS.md).

If this release fails, use the prior verified closed deployment through Vercel rollback with owner approval. Notify the college that callback availability is suspended. Recheck closure and email suppression. Preserve keys, database history and storage inventory.
