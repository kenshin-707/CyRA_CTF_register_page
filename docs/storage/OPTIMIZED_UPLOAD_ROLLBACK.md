# Rollback without losing Drive identity

1. Keep registration closed, checkout unavailable and delivery off. Pause provisioning. Record affected order counts, target, bridge version and active deployment versions privately. Preserve pending permits and evidence. Do not clear a digest, replace a reserved ID, reuse stock or delete any Drive file.
2. Remove PDF_UPLOAD_MODE from all backend instances and roll out the standard mode. Drain optimized instances and in-flight requests. Keep the same URL, root, signer pair, credential keys and session encryption key. The normal adapter can use existing bindings and the legacy signed write, inspect and read operations.
3. Check admin mode and count, signed health and private metadata only with authorization. Use the existing paid-order status path for application reconciliation under write authorization. It can commit a verified receipt. If the outcome remains uncertain, stop and investigate the original ID. Wait for permits to expire when applicable. Never charge again.
4. If necessary, select the previous version on the same Apps Script deployment after all optimized clients have drained. Do not replace the URL. Reverting the bridge first would strand new operations. Keep the additive SQL, ID history and nullable issuance lease in place. Standard mode does not use the new allocation or issuance functions.
5. Optional restricted retirement after separate approval and after draining workers:

```sql
begin;
revoke execute on function public.pdf_begin_bound(text,text,integer,text,integer),
 public.pdf_claim_issuance(text) from service_role;
notify pgrst,'reload schema';
commit;
```

Keep pdf_unused_count for the admin view. To re-enable after investigation grant execute on those same two functions to service_role only, run 0004 and 0006 and repeat manual acceptance. Never drop or truncate the inventory to reset it.

## Local source recovery

The original project has a private snapshot in .git/optimized-prod.ZYkPjb/. From that project root verify it with `sha256sum -c .git/optimized-prod.ZYkPjb/checksum`. The files.tar archive holds pre-change files including uncommitted and ignored files. Keep it restricted. The head, status and paths files capture the baseline. Extract only reviewed application paths to a private comparison directory using `tar -xf .git/optimized-prod.ZYkPjb/files.tar -C "$PRIVATE_COMPARISON_DIR" ./services/credential-service/src/pdf/routes.ts` and repeat for the remaining paths. Compare later edits before restoring. Remove newly introduced files from a future release manifest only after verifying the prior build. Never unpack over live configuration or use a blanket Git reset.
