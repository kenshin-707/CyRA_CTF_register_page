# Resend Email & 90/Day Confirmation Queue Setup — CyRA CTF 1.0

Backend email routes in `/api/emails/*` and `/api/credentials/*` use [Resend](https://resend.com) + Supabase PostgreSQL (`0005_email_queue.sql`):

1. **Confirmation Mail Queue (`/api/emails/acknowledgement` & `/api/emails/process-queue`)**:
   - Triggered automatically when `POST /api/public/registrations/:teamId/complete` finishes.
   - Enforces `EMAIL_DAILY_LIMIT` (default **90 emails per UTC day**) atomically via `claim_daily_email_batch()` in PostgreSQL (`pg_advisory_xact_lock` + `FOR UPDATE SKIP LOCKED`).
   - Can be drained via an external cron calling `POST https://your-domain.vercel.app/api/emails/process-queue` with header `X-Queue-Secret: <QUEUE_WORKER_SECRET>`, or manually from `/k3nsh1n/emails`.
2. **Credential Emails (`/api/credentials/send-emails` & `/retry-failed`)**:
   - Dispatched after administrator approval and password generation.
   - Skips participants already marked `email_sent` and passes deterministic `idempotencyKey` (`cyra-cred-<participant_id>-attempt-<n>`) to Resend.
   - Failed deliveries track `email_failed` + error message and can be retried in `/k3nsh1n/emails`.

## Environment Variables

```env
RESEND_API_KEY=re_xxxxxxxxxxxxxxxxxxxxxxxxx
EMAIL_FROM="CyRA CTF 1.0 <ctf@cyracommunity.org>"
EMAIL_REPLY_TO=contact.cyra.ctf@gmail.com
EMAIL_DAILY_LIMIT=90
QUEUE_WORKER_SECRET=your-random-secret
```

## Optional: Dedicated Email Apps Script Relay (`contact.cyra.ctf@gmail.com`)

If you prefer sending via Gmail (`contact.cyra.ctf@gmail.com`) without a verified Resend domain, deploy `google-apps-script/email-relay/Code.gs` and `google-apps-script/email-relay/appsscript.json` from the `contact.cyra.ctf@gmail.com` account, set `APPS_SCRIPT_SHARED_SECRET` in Script Properties, and configure:

```env
EMAIL_APPS_SCRIPT_WEB_APP_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
EMAIL_APPS_SCRIPT_SHARED_SECRET=same-64-char-hex-secret
EMAIL_REPLY_TO=contact.cyra.ctf@gmail.com
```

When `EMAIL_APPS_SCRIPT_WEB_APP_URL` is set, the backend sends all confirmation and credential emails through that Apps Script relay (while keeping `APPS_SCRIPT_WEB_APP_URL` for Google Drive ID uploads). Resend credentials (`RESEND_API_KEY` and `EMAIL_FROM`) become optional.
