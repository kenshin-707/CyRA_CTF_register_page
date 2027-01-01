# CyRA confirmation relay setup

Delivery is off by default. This guide describes manual commissioning during an authorized release window. No registration or payment switch needs to change. Never use real participant data for commissioning.

## 1. Prepare the existing queue

1. Back up the database and record the previous app and email script versions. Pause every previous sender, including external callers. Confirm the dashboard switch is off. Inspect the queue privately. Review the recipients and eligibility of any backlog before enabling. Never requeue a historical attempt without conclusive evidence.
2. Use the original fresh schema with the existing timeline and admin updates. Keep the existing PDF and pricing updates in their normal order. In Supabase SQL Editor as owner, run [0008_confirmation_relay.sql](../../supabase/updates/0008_confirmation_relay.sql) once. It refuses an enabled switch, processing rows or previously attempted unsent rows. If it stops, roll back the transaction and reconcile those rows first. Do not clear their history.
3. Run [0009_verify_confirmation_relay.sql](../../supabase/updates/0009_verify_confirmation_relay.sql) read-only. Require ten true results. These are the post-cutover mail checks. The earlier fresh bootstrap verifier expects the old batch grant and search path and is for initial setup only.
4. In the event settings check the Discord invite URL uses HTTPS and discord.gg or discord.com. Verify qualifier, finals and awards times in the centralized IST timeline. Template failures before dispatch consume bounded retries.

## 2. Configure the existing Google email project

Use contact.cyra.ctf@gmail.com as the script owner, deployment executor and trigger owner. The PDF project stays separate. Save the current email source and properties privately.

1. Generate two independent random 32-byte secrets encoded as 64 lowercase hex characters using a secure generator. Keep these in a password manager. Never copy storage, credential encryption or session keys. Use separate keys for signing and scheduling.
2. In the existing Gmail Apps Script project replace Code.gs and appsscript.json with the versions in google-apps-script/email-relay/. Show the manifest via Project Settings if necessary. The manifest uses V8 and Asia/Kolkata. Review the email identity, send-mail and external-request scopes.
3. In Project Settings → Script properties configure the following names.

| Property | Purpose |
|---|---|
| EMAIL_APPS_SCRIPT_SHARED_SECRET | New signing key, identical to the backend email key. The legacy APPS_SCRIPT_SHARED_SECRET is unused. |
| QUEUE_WORKER_SECRET | Separate scheduler key matching the backend. Required only for automatic processing. |
| EMAIL_WORKER_URL | Exact canonical HTTPS production origin followed by /api/emails/tick. No query, trailing slash, login redirect or preview URL. Required only for scheduling. |

Preserve all delivery_*, nonce_* and rolling properties. Do not reset the property store when changing versions or keys. Limit script editors to trusted operators.

4. From Deploy → Manage deployments edit the email web app and select New version, or create a Web app deployment if none exists. Execute as the deploying owner, allow Anyone including anonymous callers, approve the expected scopes and use the stable /exec URL. HMAC authentication is mandatory at the application layer. Retire unprotected or obsolete email deployments before activation. Do not touch the storage deployment. See [Google web app deployment](https://developers.google.com/apps-script/guides/web).
5. Leave time triggers off until the backend and paused checks are verified.

## 3. Set backend variables during a separately approved release

Use backend secrets only. Leave all frontend variables alone. The following is a template with empty placeholders, not a working configuration.

```dotenv
EMAIL_PROVIDER=apps_script
EMAIL_APPS_SCRIPT_URL=
EMAIL_APPS_SCRIPT_SHARED_SECRET=
EMAIL_DAILY_LIMIT=95
QUEUE_WORKER_SECRET=
```

Fill the URL and secrets from step 2 before selecting apps_script. The URL must match https://script.google.com/macros/s/DEPLOYMENT_ID/exec. Set the limit from 1 to 95. Use the exact scheduler key format above or omit the worker secret for manual-only operation. Remove obsolete Resend settings during cutover. Do not use VITE_ prefixes. Missing EMAIL_PROVIDER defaults to disabled. Omit unused relay settings while disabled. A malformed supplied configuration can prevent backend initialization.

Release the backend and admin frontend together when authorized. The existing single Vercel function serves the new endpoints. With the database switch still off, open /k3nsh1n/emails as an administrator. Expect Healthy, a numeric remaining quota and paused delivery. Opening this view performs a signed health check if configured. It never sends a confirmation. If unavailable, check deployment version, owner, secret, permissions and connectivity. A migration warning requires steps 1–3 of the database setup.

## 4. Schedule and activate separately

There is no configured Vercel cron in this checkout. The actual subscription was not inspected. [Vercel scheduling limits](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing) restrict Hobby cron to once daily. Use the existing script's [installable time trigger](https://developers.google.com/apps-script/guides/triggers/installable) for subdaily operation without another service.

1. While paused, run processConfirmations once from the Apps Script editor with the worker URL and secret set. It must return without error. Check that no queue state changed. A non-200 result requires investigation. The trigger does not follow redirects.
2. In Triggers → Add Trigger select processConfirmations, Head, Time-driven, Minutes timer, Every 15 minutes. Authorize as the same sender. Keep one trigger only. Head uses saved source, so keep it synchronized with the web app version. Verify the first paused execution in Executions. No Vercel cron, browser polling or continuously running server is required.
3. Only with separate approval, after reviewing all pending work, select Enable Outgoing Emails in Email Delivery and confirm. The next tick can send up to five eligible confirmations. Process next confirmation requests one eligible job and is a real send when enabled. Do not use it to test connectivity.
4. Monitor remaining quota, deferred and uncertain rows. After correcting a known pre-send problem, authorized admins can requeue failed rows. For uncertain rows use Check receipt, which never sends. If there is no signed positive receipt, retain the hold and investigate privately. A missing receipt does not establish non-delivery.

## Stop and rollback

Pause outgoing mail first and disable the trigger. A previously claimed call can finish. Preserve both ledgers and reconcile in-flight work before changing any deployment. Disable EMAIL_PROVIDER and revoke the scheduler key in a controlled release. Keep migration 0008 and its restrictions in place for a paused rollback. An older sender cannot interpret the new states. Do not restore the old claim grant, resend or overwrite the queue from backup. Restore code only with dispatch disabled and review data compatibility separately.
