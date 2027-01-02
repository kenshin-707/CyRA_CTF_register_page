# Before enabling the college bank gateway

Obtain the official integration package and written answers from the college.

1. Supply separate sandbox and live URLs, merchant onboarding steps, approved redirect origins, TLS requirements and secure secret delivery and rotation instructions.
2. Distinguish browser return, asynchronous notification and status enquiry. Confirm URLs, HTTP methods, body encoding, maximum bytes, canonical signed bytes, authentication, replay protection, time windows and required acknowledgement responses. Obtain test vectors.
3. Specify order creation, merchant and bank identifiers, INR units, expiry, duplicate handling, retry timing, pending and delayed settlement, cancellation, refund and reconciliation rules. Confirm how to resolve conflicting results and late success after expiry.
4. Agree on redaction, permitted data, retention, bank support and incident procedures. Never send credentials or ID documents to the bank.

## Implementation gates

- Add authenticated, narrowly scoped order and status endpoints in the backend. Check the live event window, manual closure, capacity, consent, uniqueness and authoritative configured fee (currently ₹200 per participant). Atomically create or reuse one pending order with a unique reference. Never trust an amount or payment result from the frontend.
- In apps/registration/src/services/collegePayment.ts implement CollegePaymentHandoff only after the contract is approved. Use the Pay Now gesture to open a same-origin handoff in a separate tab with noopener and noreferrer. Keep CheckoutPage and RegistrationWizard mounted with the draft, consent and File in memory. Handle popup blocking and resume the same order without a second charge.
- Replace the pending adapter only after verifying raw bank notifications and implementing authenticated server reconciliation. Verify identity, exact amount, currency, order ownership and final status. Deduplicate notifications and settle atomically. Browser navigation never settles an order.
- Monitor status with bounded backoff and refocus checks. Retain pending orders across timeouts. Permit retry or cancellation only after authoritative reconciliation. Resume paid orders with opaque recovery proof. If memory was lost, request the PDF again only when needed. Reuse the immutable Drive ID, verified receipt, payment-gated upload and idempotent completion, credential and confirmation operations.
- Test in isolation before independent approval to activate payments, registration or email. Cover delayed, duplicate and invalid notifications, cancellation, restart, lost responses, popup failure, capacity and late settlement. Keep the preview isolated from all gateway code. The older college guide describes a proposed return route. This release reserves the callback URL for the backend.
