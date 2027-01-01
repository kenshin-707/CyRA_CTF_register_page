-- Additive, fresh schema only. Run once as owner. No backfill or activation.
begin;
create table cyra_private.pdf_drive_ids (
  file_id text primary key check(file_id ~ '^[A-Za-z0-9_-]{10,128}$'),
  target text not null check(target ~ '^[a-f0-9]{64}$'),
  consumed_at timestamptz
);
create index pdf_drive_available on cyra_private.pdf_drive_ids(target,file_id) where consumed_at is null;
alter table cyra_private.pdf_drive_ids enable row level security;
revoke all on cyra_private.pdf_drive_ids from public,anon,authenticated,service_role;
-- No client can grant itself a batch. Owner imports the CLI's verified ID list.
create function cyra_private.import_pdf_ids(p_target text,p_ids text[]) returns integer
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if cardinality(p_ids) is null or cardinality(p_ids) not between 1 and 100
    or exists(select 1 from public.pdf_orders where reserved_id=any(p_ids))
    then raise exception 'Invalid Drive batch'; end if;
  insert into cyra_private.pdf_drive_ids(file_id,target) select unnest(p_ids),p_target;
  return cardinality(p_ids);
end $$;
revoke all on function cyra_private.import_pdf_ids(text,text[]) from public,anon,authenticated,service_role;

create function public.pdf_unused_count(p_target text) returns integer
language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select count(*)::integer from cyra_private.pdf_drive_ids where target=p_target and consumed_at is null
$$;

create function public.pdf_begin_bound(p_hash text,p_digest text,p_limit int,p_target text,p_size integer)
returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare k uuid; chosen text;
begin
  if p_size is null or p_size not between 1 and 2999999 then raise exception 'Invalid size'; end if;
  -- Locks paid order and enforces the existing global ten-permit ceiling.
  k := public.pdf_transfer(p_hash,p_digest,p_limit);
  if k is null then return null; end if;
  select reserved_id into strict chosen from public.pdf_orders
    where session_hash=p_hash and storage_target=p_target and storage_provider='drive';
  if chosen is null then
    select file_id into chosen from cyra_private.pdf_drive_ids
      where target=p_target and consumed_at is null order by file_id limit 1 for update;
    if chosen is null then
      -- Keep this permit. The backend must call pdf_bind_storage before writing.
      return jsonb_build_object('token',k,'file',null,'empty',true);
    end if;
    update cyra_private.pdf_drive_ids set consumed_at=clock_timestamp() where file_id=chosen;
  end if;
  perform public.pdf_bind_storage(p_hash,k,p_digest,p_target,chosen,p_size);
  return jsonb_build_object('token',k,'file',chosen,'empty',false);
end $$;

-- Prevent simultaneous workers generating candidate credentials for the same
-- stored order. The original pdf_finish lock remains the final commit fence.
alter table public.pdf_orders add column issuance_until timestamptz;
create function public.pdf_claim_issuance(p_hash text) returns boolean
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  update public.pdf_orders set issuance_until=clock_timestamp()+interval '30 seconds'
    where session_hash=p_hash and paid_at is not null and file_id is not null
    and completed_at is null and (issuance_until is null or issuance_until<=clock_timestamp());
  return found;
end $$;
revoke all on function public.pdf_unused_count(text),public.pdf_begin_bound(text,text,integer,text,integer),
 public.pdf_claim_issuance(text) from public,anon,authenticated;
grant execute on function public.pdf_unused_count(text),public.pdf_begin_bound(text,text,integer,text,integer),
 public.pdf_claim_issuance(text) to service_role;
notify pgrst,'reload schema';
commit;
