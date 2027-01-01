# CyRA timeline update

## Installation

Use the fresh schema with its single seeded event. On a new project, complete the existing fresh installation first. On an existing project do not replay the original schema or seed. Keep registration and checkout closed, pause admin editing and back up the event row and the current public.pdf_admit(text,jsonb,text) definition and grants privately before changing anything.

Run the following **read-only** preflight in Supabase SQL Editor.

```sql
begin read only;
set local time zone 'Asia/Kolkata';
select count(*) as event_rows from public.event_config;
select registration_open, closure_reason, outgoing_emails_enabled, registration_closes_at,
       qualifiers_start_at, qualifiers_end_at, finals_start_at, finals_end_at,
       award_ceremony_start_at, award_ceremony_end_at, timeline_events
from public.event_config;
select to_regprocedure('public.pdf_admit(text,jsonb,text)') as admission,
       exists(select from information_schema.columns where table_schema='public'
       and table_name='event_config' and column_name='registration_opens_at') as already_installed;
select pg_get_functiondef('public.pdf_admit(text,jsonb,text)'::regprocedure);
rollback;
```

1. Confirm one event, manual closure and email suppression. Stop for review if the function differs from supabase/fresh/0001_cyra_schema.sql, the opening column already exists, or the dates disagree with the intended schedule.
2. Check the backfill. Six saved cards take precedence over the older columns. Missing times use prior IST clock times on the selected day. An empty schedule uses existing timestamps and the former admission opening of 15 December 2026 at midnight IST. Review any custom titles, badges and descriptions for embedded dates and durations. These are free text. Remove dated wording through the editor. Card order and visibility are presentation settings. Only finals and awards support a separate end time on the same IST day. Qualifiers have separate start and end cards and can span days.
3. In a maintenance window, run the complete [0001_event_schedule.sql](../../supabase/updates/0001_event_schedule.sql) once in SQL Editor. It uses one transaction, updates only event configuration and admission logic, and requests a PostgREST schema refresh. Invalid or out-of-order milestones abort the transaction. Review the data before retrying. No new role, secret, publication, scheduler or email worker is required.
4. Verify before serving the matching application build.

```sql
begin read only;
set local time zone 'Asia/Kolkata';
select registration_open, closure_reason, outgoing_emails_enabled,
       registration_opens_at, registration_closes_at,
       qualifiers_start_at, qualifiers_end_at, finals_start_at, finals_end_at,
       award_ceremony_start_at, award_ceremony_end_at, timeline_events,
       timeline_updated_at from public.event_config;
select conname, convalidated from pg_constraint
where conrelid='public.event_config'::regclass
and conname in ('schedule_order','timeline_metadata_only');
select r, has_function_privilege(r,'public.pdf_admit(text,jsonb,text)','EXECUTE') as can_admit
from unnest(array['anon','authenticated','service_role']) as roles(r);
rollback;
```

Expect unchanged locks, eight intended instants, metadata without date/time fields or null, two validated constraints and admission privileges false, false, true. If checks fail keep the site closed. Use the saved definition, grants and row to prepare a reviewed rollback with the prior build, including reversal of the new constraints and column. Rehearse on a disposable database first. Do not restore unrelated registration data.

## Operation

Open /k3nsh1n as an authorized administrator, select Timeline Management and review all six milestones. The editor accepts IST wall times, with registration closing at second 59 of the selected minute. Saving updates all eight timestamps in a single row update. A schedule edit never enables registration. Manual closure, capacity checks, the payment gate and the closed-release lock are independent. The event edition used by historical registration identifiers stays unchanged.

Verify the homepage, /rules and /register in separate tabs. Same-origin tabs receive a schedule notification. A separate browser viewing the public site uses the existing visible-page stats refresh (up to 30 seconds plus network time) or refreshes on return. Already delivered email cannot change. Future confirmations render the schedule loaded by the queue processor. Do not enable delivery for this check.
