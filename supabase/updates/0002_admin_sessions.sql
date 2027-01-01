-- Apply once as database owner on the fresh schema.
begin;
set local search_path=pg_catalog,public,pg_temp;
set local lock_timeout='5s';
create table cyra_private.admin_sessions(
 sid text primary key check(sid ~ '^[0-9a-f]{64}$'),
 actor uuid not null references public.admin_users(id) on delete cascade,
 envelope text,
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null default (clock_timestamp()+interval '8 hours'),
 idle_until timestamptz not null default (clock_timestamp()+interval '30 minutes'),
 revoked_at timestamptz,
 access_until timestamptz not null,
 generation int not null default 0,
 lease uuid, leased_until timestamptz,
 check((revoked_at is null)=(envelope is not null))
);
create index admin_sessions_actor on cyra_private.admin_sessions(actor) where revoked_at is null;
create index admin_sessions_expiry on cyra_private.admin_sessions(least(idle_until,expires_at));
create table cyra_private.auth_limits(
 bucket text primary key check(bucket ~ '^[0-9a-f]{64}$'), until_at timestamptz not null, hits int not null
);
create index auth_limits_expiry on cyra_private.auth_limits(until_at);
alter table cyra_private.admin_sessions enable row level security;
alter table cyra_private.auth_limits enable row level security;
revoke all on cyra_private.admin_sessions,cyra_private.auth_limits from public,anon,authenticated,service_role;

create function cyra_private.invalidate_admin_sessions() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if (old.role,old.email,old.is_active) is distinct from (new.role,new.email,new.is_active) then
   update cyra_private.admin_sessions set revoked_at=clock_timestamp(),envelope=null
    where actor=old.id and revoked_at is null;
 end if;
 return new;
end $$;
revoke all on function cyra_private.invalidate_admin_sessions() from public,anon,authenticated,service_role;
create trigger admin_sessions_changed after update of role,email,is_active on public.admin_users
 for each row execute function cyra_private.invalidate_admin_sessions();

-- Only trusted backend code supplies the digest. No token plaintext reaches SQL.
create function public.cyra_admin_session(op text, k text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
 s cyra_private.admin_sessions; a public.admin_users; t timestamptz:=clock_timestamp();
 n int; target uuid; flag boolean;
begin
 if op='limit' then
   delete from cyra_private.auth_limits where bucket in
    (select bucket from cyra_private.auth_limits where until_at<=t limit 64);
   insert into cyra_private.auth_limits as l values(k,t+interval '10 minutes',1)
   on conflict(bucket) do update set hits=case when l.until_at<=t then 1 else l.hits+1 end,
    until_at=case when l.until_at<=t then t+interval '10 minutes' else l.until_at end returning hits into n;
   return to_jsonb(n<=10);
 end if;
 if op='create' then
   select * into a from public.admin_users where id=(args->>'actor')::uuid
     and lower(email)=lower(args->>'email') and is_active for share;
   if not found then return null; end if;
   delete from cyra_private.admin_sessions where sid in
    (select sid from cyra_private.admin_sessions where least(idle_until,expires_at)<=t limit 64);
   insert into cyra_private.admin_sessions(sid,actor,envelope,access_until)
    values(k,a.id,args->>'envelope',to_timestamp((args->>'expiry')::double precision)) returning * into s;
   insert into public.admin_audit_logs(actor_id,actor_email,action,target_type,target_id)
    values(a.id,a.email,'admin.login','admin_users',a.id::text);
 elsif op='revoke' then
   update cyra_private.admin_sessions set revoked_at=t,envelope=null where sid=k and revoked_at is null;
   return 'true';
 elsif op='active' then
   perform pg_advisory_xact_lock(hashtext('cyra_admin_directory'));
   target:=(args->>'target')::uuid; flag:=(args->>'active')::boolean;
   select u.* into a from public.admin_users u join cyra_private.admin_sessions j on j.actor=u.id
     where j.sid=k and j.revoked_at is null and least(j.idle_until,j.expires_at,j.access_until)>clock_timestamp()
      and u.is_active and u.role='super_admin' for update of u,j;
   if not found or target=a.id or flag is null then return 'false'; end if;
   update public.admin_users set is_active=flag,updated_at=clock_timestamp() where id=target;
   if not found then return 'false'; end if;
   insert into public.admin_audit_logs(actor_id,actor_email,action,target_type,target_id,details)
    values(a.id,a.email,'admin.access','admin_users',target::text,jsonb_build_object('active',flag));
   return 'true';
 else
   select * into s from cyra_private.admin_sessions where sid=k and revoked_at is null for update;
   t:=clock_timestamp();
   if not found or least(s.expires_at,s.idle_until)<=t then return null; end if;
   select * into a from public.admin_users where id=s.actor and is_active;
   if not found then return null; end if;
   if op='claim' then
     if s.lease is not null or s.generation is distinct from (args->>'version')::int then return 'false'; end if;
     update cyra_private.admin_sessions set lease=(args->>'lease')::uuid,leased_until=t+interval '12 seconds' where sid=k;
     return 'true';
   elsif op='rotate' then
     if s.lease is null or s.lease is distinct from (args->>'lease')::uuid or s.leased_until<=t
       or s.generation is distinct from (args->>'version')::int then return null; end if;
     update cyra_private.admin_sessions set generation=generation+1,envelope=args->>'envelope',
      access_until=to_timestamp((args->>'expiry')::double precision),lease=null,leased_until=null
      where sid=k returning * into s;
   elsif op='read' then
     if s.lease is not null and s.leased_until<=t then return null; end if;
     if s.idle_until<t+interval '29 minutes' then
       update cyra_private.admin_sessions set idle_until=t+interval '30 minutes' where sid=k;
     end if;
   else raise exception 'Unsupported operation';
   end if;
 end if;
 return jsonb_build_object('profile',jsonb_build_object('id',a.id,'email',a.email,'role',a.role,
  'full_name',a.full_name,'created_at',a.created_at,'is_active',a.is_active),
  'envelope',s.envelope,'version',s.generation,'expiry',extract(epoch from s.access_until),'busy',s.lease is not null);
end $$;
revoke all on function public.cyra_admin_session(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.cyra_admin_session(text,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
