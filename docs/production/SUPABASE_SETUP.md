# Fresh database installation and cutover

The production owner reports installation through 0009. Do not replay completed SQL. The following is the order for a new isolated database only. Use the SQL Editor as the owner with a restorable backup and review every file before execution.

1. Apply [fresh schema](../../supabase/fresh/0001_cyra_schema.sql) and [closed event](../../supabase/fresh/0002_event_config.sql). Create and confirm the administrator through Auth. Substitute the UUID and email in a private editor copy of [admin setup](../../supabase/fresh/0003_admin_setup.sql). Keep the repository placeholders intact. Run [bootstrap verification](../../supabase/fresh/0004_verify_installation.sql) before grant changes.
2. Follow [timeline installation](../timeline/EVENT_TIMELINE_SETUP.md) then [session installation](../authentication/BACKEND_MEDIATED_PHASE2_SETUP.md) for updates 0001 through 0004. Coordinate the permission cutover with the cookie-only app. Anonymous access to event_config is deliberately revoked.
3. Follow [storage installation](../storage/OPTIMIZED_UPLOAD_SETUP_GUIDE.md) for 0005 and 0006. Do not generate or reimport stock on an initialized target.
4. [0007](../../supabase/updates/0007_registration_fee.sql) is only for a prior closed ₹250 installation with no teams or orders. New bootstrap already has ₹200 and must skip it.
5. Follow [email installation](../email/EMAIL_RELAY_SETUP_GUIDE.md) for 0008 and 0009 while delivery is paused. Keep scheduling off for this release.

For an existing installation use only read-only verification 0004, 0006 and 0009 under updates. Do not run bootstrap checks expecting pre-cutover grants against the current project. Keep historical migrations and seed files as evidence. They are not an installation path for this site.
