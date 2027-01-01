# Rollback and recovery

The original working tree, including Git metadata, ignored files, dependencies, secrets and untracked edits, was copied before branching into ~/Projects/cyra-migration-backup/original. The parent is private to the owner. This local copy is not independently encrypted by the migration. Keep it private and arrange encrypted offline retention. The sibling status file records the original dirty state. Never publish either file set.

## Restore the pre-migration source

1. Stop only this project's local processes. Preserve a separate snapshot of the current branch and all work added since the backup. A branch switch alone cannot restore uncommitted edits.
2. Copy the private original snapshot to an unused owner-only path. Verify before use. These commands are for a future recovery, not part of commissioning.

```sh
umask 077
backup="$HOME/Projects/cyra-migration-backup"
restore="$(mktemp -d "$HOME/Projects/cyra-restore.XXXXXXXX")"
cp -a "$backup/original/." "$restore/"
diff -qr "$backup/original" "$restore"
git -C "$restore" branch --show-current
git -C "$restore" rev-parse HEAD
git -C "$restore" status --porcelain -uall | diff "$backup/status" -
```

3. Expect feature/automatic-reservation-recycling at 02c2b0b94eb354b5eba46e24c20bc646d9eee9c8. Investigate differences before switching local paths. Keep the migration tree and snapshot intact. Do not reset, clean or replace unrelated work.

## Hosted incident response

No hosted rollback is needed for this local migration. For a future incident, close new admissions and stop dispatch. Preserve provider callbacks, reconciliation, paid recovery and independent audit evidence. Snapshot payment events, status, credential versions, bound file IDs and mail delivery IDs privately. Restore a known compatible closed frontend and API together, with matching fresh database, keys and Drive target. If unavailable, serve maintenance and retain restricted paid-order support. Never reconnect the legacy application to the fresh database. Never replay payment captures, credential issuance, emails, install SQL or cleanup scripts. Prefer forward-only corrections. Reconcile every affected order and authorize reopening separately.
