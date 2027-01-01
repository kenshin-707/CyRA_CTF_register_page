# Phase 2 rollback

Keep registration and email delivery closed. Never restore data tables to undo a frontend change. Preserve receipts, Google Drive IDs, historical credentials, audit logs, participant recovery state and key versions.

## Before changing anything

Record the deployed frontend and function versions, the current grants, verified backups and the last working configuration privately. The local pre-change archive under `.git/cyra-phase2/` includes sensitive ignored files. It is a development safety copy, not a deployment package or a hosted database backup. Compare individual files in an access-restricted workspace. Do not unpack it over newer changes, use a Git reset or distribute its contents.

## Order

1. Stop new administrator operations and drain requests. Prefer the last compatible cookie-based build. Investigate configuration, key consistency, origin headers and API reachability before considering the older browser SDK.
2. If only 0002 has been installed, old grants are still present. If 0003 has been installed, restoring the old browser client requires explicit authorization to restore direct data permissions. Confirm the saved baseline and RLS first. Run only the matching statements below as owner. Skip grants that were absent in your baseline.
3. Restore the prior matched application pair and its original frontend build settings only if deliberately returning to Phase 1. This restores direct browser Supabase traffic and its connectivity dependency. Do not expose backend keys or allow cookie and legacy bearer authorization together on a single build.
4. Invalidate sessions and remove the new authentication entry point when no cookie build is serving. Retain the private tables for investigation. The example below does not drop tables, functions, historical logs or any registration data. If reinstalling, review existing objects before any SQL replay.
5. Verify former access policy checks, role controls, administrator login and logout, public closure, dashboard reads, timeline, disabled gateway and suppressed mail. Keep the site closed if the checks disagree.

### Optional permission reversal for a verified fresh baseline after 0003

```sql
begin;
grant select on public.event_config to anon, authenticated;
grant select on public.admin_users, public.teams, public.participants,
 public.registration_history, public.credential_export_audit_logs to authenticated;
grant execute on function public.cyra_set_active(uuid,boolean) to authenticated;
notify pgrst, 'reload schema';
commit;
```

### Manual session retirement after the cookie build is drained

```sql
begin;
update cyra_private.admin_sessions
set revoked_at=clock_timestamp(), envelope=null
where revoked_at is null;
revoke execute on function public.cyra_admin_session(text,text,jsonb) from service_role;
notify pgrst, 'reload schema';
commit;
```

Use provider-side administrative revocation as needed. Clear the affected application's administrator cookies. Never print tokens or decrypt rows to diagnose a rollback. The role-change trigger may remain in place. Restore service-only execute permission only when reactivating the reviewed cookie implementation. For key compromise, revoke sessions, replace only the dedicated session key across all instances and require new logins. Never rotate historical participant encryption keys as part of this procedure.
