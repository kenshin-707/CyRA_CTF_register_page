-- The event singleton index prevents duplicate configuration.
insert into public.event_config(event_name,event_year,registration_open,closure_reason,outgoing_emails_enabled,
  min_team_size,max_team_size,fee_per_participant_inr,award_venue,contact_email,
  registration_closes_at,qualifiers_start_at,qualifiers_end_at,finals_start_at,finals_end_at,
  award_ceremony_start_at,award_ceremony_end_at)
values ('CyRA CTF 1.0',2027,false,'manual_closed',false,1,4,200,'Seminar Hall','contact.cyra.ctf@gmail.com',
 '2027-01-05T23:59:59+05:30','2027-01-09T18:00:00+05:30','2027-01-10T18:00:00+05:30',
 '2027-01-23T10:00:00+05:30','2027-01-23T18:00:00+05:30','2027-01-23T18:00:00+05:30',
 '2027-01-23T19:00:00+05:30') on conflict do nothing;
