-- Existing fresh-schema installations only. Run once as owner in SQL Editor
-- while closed. Abort on any existing team/order rather than repricing history.
begin;
set local lock_timeout = '5s';
lock table public.event_config, public.teams, public.pdf_orders in access exclusive mode;
do $$
declare old_team_check name;
begin
  if (select count(*) from public.event_config where not registration_open
      and fee_per_participant_inr=250) <> 1 then
    raise exception 'Expected one closed event at the previous price';
  end if;
  if exists(select from public.teams) or exists(select from public.pdf_orders) then
    raise exception 'Existing team or order found. Stop for historical pricing review.';
  end if;
  -- PostgreSQL can assign a table-level name to this two-column constraint.
  select conname into strict old_team_check from pg_constraint
    where conrelid='public.teams'::regclass and contype='c'
      and pg_get_constraintdef(oid) like '%expected_amount_inr%team_size%250%';
  execute format('alter table public.teams drop constraint %I',old_team_check);
end $$;
alter table public.teams add constraint teams_expected_amount_inr_check
  check (expected_amount_inr = team_size * 200);
alter table public.pdf_orders drop constraint pdf_orders_amount_check,
  add constraint pdf_orders_amount_check check (amount in (200,400,600,800));
alter table public.event_config drop constraint event_config_fee_per_participant_inr_check,
  alter column fee_per_participant_inr set default 200;
update public.event_config set fee_per_participant_inr=200 where fee_per_participant_inr=250;
alter table public.event_config add constraint event_config_fee_per_participant_inr_check
  check (fee_per_participant_inr=200);
commit;

select fee_per_participant_inr, registration_open,
       array(select n*fee_per_participant_inr from generate_series(1,4) n) as team_totals
from public.event_config;
