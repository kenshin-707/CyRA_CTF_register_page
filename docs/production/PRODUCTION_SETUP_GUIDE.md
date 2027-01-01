# Closed production setup

Use the [deployment guide](VERCEL_DEPLOYMENT_GUIDE.md), [environment checklist](VERCEL_ENV_CHECKLIST.md) and [database setup](SUPABASE_SETUP.md) together. The existing project has already undergone session and permission cutover. The current release uses backend-only Supabase access, preallocated Drive IDs and a paused Gmail relay. Never import historical environment bundles or install an old sender.

Keep registration and outgoing mail false. Check configuration read-only in SQL Editor when authorized.

```sql
select registration_open, closure_reason, outgoing_emails_enabled, fee_per_participant_inr,
       min_team_size, max_team_size from public.event_config;
select status,count(*) from public.email_queue group by status;
```

Before any later activation complete the [security checklist](PRODUCTION_SECURITY_CHECKLIST.md). See [deployment rollback](DEPLOYMENT_ROLLBACK.md) for incidents and [historical rollback](PRODUCTION_ROLLBACK_GUIDE.md) for the earlier migration record.
