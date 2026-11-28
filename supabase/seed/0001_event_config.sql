-- ============================================================================
-- CyRA CTF 1.0 — Seed Event Configuration (January 2027)
-- ============================================================================

INSERT INTO public.event_config (
  event_name,
  event_year,
  registration_open,
  registration_closes_at,
  qualifiers_start_at,
  qualifiers_end_at,
  finals_start_at,
  finals_end_at,
  award_ceremony_start_at,
  award_ceremony_end_at,
  award_venue,
  min_team_size,
  max_team_size,
  fee_per_participant_inr,
  payment_qr_path,
  payment_upi_id,
  payment_instructions
)
SELECT
  'CyRA CTF 1.0',
  2027,
  true,
  '2027-01-05T23:59:59+05:30',
  '2027-01-09T18:00:00+05:30',
  '2027-01-10T18:00:00+05:30',
  '2027-01-23T10:00:00+05:30',
  '2027-01-23T18:00:00+05:30',
  '2027-01-23T18:00:00+05:30',
  '2027-01-23T19:00:00+05:30',
  'Convention Center',
  1,
  4,
  250,
  '/payment_qr.jpeg',
  'cyra-ctf@upi',
  'Scan payment_qr.jpeg, pay ₹250 per participant, and upload your transaction ID and receipt.'
WHERE NOT EXISTS (SELECT 1 FROM public.event_config);
