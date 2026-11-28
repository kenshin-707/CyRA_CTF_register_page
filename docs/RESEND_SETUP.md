# Resend Email Setup Guide — CyRA CTF 1.0

The separate `/credential-service` uses [Resend](https://resend.com) to send:
1. **Registration Acknowledgement Emails** (`POST /api/emails/acknowledgement`) when a team submits registration.
2. **Official CTF Credential Emails** (`POST /api/credentials/send-emails` and `/retry-failed`) after admin approval and password generation.

## 1. Domain & API Key Setup

1. Create a Resend account and add your sending domain (e.g. `cyracommunity.org`).
2. Add the DNS records (`SPF`, `DKIM`, `DMARC`) provided by Resend and wait for verification.
3. Generate an API key with **Sending access** and set it in `credential-service/.env`:

```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxxx
EMAIL_FROM="CyRA CTF 1.0 <ctf@cyracommunity.org>"
EMAIL_REPLY_TO=support@cyracommunity.org
```

## 2. Credential Email Specification

- **Subject**: `Your CyRA CTF 1.0 Credentials`
- **Idempotency**:
  - `ctf_credentials` enforces `UNIQUE(participant_id)` so duplicate password generation is prevented.
  - Email sends skip any credential already marked `email_sent` and pass a deterministic `idempotencyKey` (`cyra-cred-<participant_id>-attempt-<n>`) to Resend.
  - Failed deliveries are marked `email_failed` with the error message and can be safely retried from `/admin`.
