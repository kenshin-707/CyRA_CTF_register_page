# Closed deployment rollback

Before any approved change, record the currently promoted deployment, source revision, domain routing and effective setting names in a private release log. Establish which deployment is compatible with the fresh database, backend sessions, current permissions and closed controls. Keep key versions, storage identity, queue history and operator inventories intact. Never put secrets in this log.

1. If a gate fails before promotion, leave the live alias untouched. Stop further merges and automatic production builds. Preserve diagnostics with secrets removed.
2. If a promoted version fails, obtain incident authorization. Keep registration and dispatch paused. A previous deployment that uses the old database, anonymous access, legacy payments or old mail sender is unsafe. Verify compatibility before any alias change.
3. For a verified compatible release use the existing project's Vercel deployment rollback or promotion control with approval. If no such release exists, restrict traffic with the owner and prepare a reviewed forward fix. Avoid rolling back schema grants or changing keys. Do not reactivate a retired sender.
4. Check HTTPS, health, closed status, ₹200 pricing, account restrictions, cookie flags, private PDF access and disabled delivery using the deployment guide. Reconcile paid orders using the originally bound Drive ID. Preserve uncertain email markers and do not replay submissions.
5. Reconcile Git through an approved forward commit or reviewed revert. No force push. Confirm the next production build will not reintroduce the problem.

The operator has an external private archive of the complete pre-cleanup working tree, Git metadata and checksums. Use sha256sum -c against the private checksum manifest and extract into a new restricted directory for selective recovery. The backup contains sensitive local material and must never become the deployment directory. The [earlier rollback record](PRODUCTION_ROLLBACK_GUIDE.md) is historical.
