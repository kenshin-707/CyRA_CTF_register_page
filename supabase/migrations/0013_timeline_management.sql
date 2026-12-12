-- ============================================================================
-- CyRA CTF 1.0 — Editable Timeline Configuration on event_config
-- Non-destructive migration: adds timeline JSONB configuration & audit metadata
-- on existing public.event_config without altering live registration closure rules.
-- ============================================================================

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS timeline_events JSONB,
  ADD COLUMN IF NOT EXISTS timeline_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS timeline_updated_by UUID REFERENCES public.admin_users(id) ON DELETE SET NULL;

UPDATE public.event_config
SET timeline_events = '[
  {
    "key": "registration_opens",
    "title": "Registration Opens",
    "date": "2026-12-15",
    "start_time": "",
    "end_time": "",
    "badge": "Phase 00 · Enlistment",
    "description": "Registration officially opens for CyRA CTF 1.0.",
    "display_order": 1,
    "visible": true
  },
  {
    "key": "registration_closes",
    "title": "Registration Closes",
    "date": "2027-01-05",
    "start_time": "23:59",
    "end_time": "",
    "badge": "Phase 01 · Enlistment Closes",
    "description": "Final deadline for Internal and External team registrations and payment submissions.",
    "display_order": 2,
    "visible": true
  },
  {
    "key": "online_qualifiers_start",
    "title": "Online Qualifiers Start",
    "date": "2027-01-09",
    "start_time": "18:00",
    "end_time": "",
    "badge": "Round 1 · Jeopardy Begins",
    "description": "24-hour online Jeopardy CTF qualifiers begin featuring Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intel challenges.",
    "display_order": 3,
    "visible": true
  },
  {
    "key": "online_qualifiers_end",
    "title": "Online Qualifiers End",
    "date": "2027-01-10",
    "start_time": "18:00",
    "end_time": "",
    "badge": "Round 1 · Jeopardy Ends",
    "description": "24-hour online Jeopardy CTF concludes and scoreboard freezes for Round 2 finalist verification.",
    "display_order": 4,
    "visible": true
  },
  {
    "key": "offline_finals",
    "title": "Offline Finals",
    "date": "2027-01-23",
    "start_time": "10:00",
    "end_time": "18:00",
    "badge": "Round 2 · King of the Hill",
    "description": "Offline King of the Hill (KoTH) final round. Accommodation and meals provided for finalists.",
    "display_order": 5,
    "visible": true
  },
  {
    "key": "award_ceremony",
    "title": "Award Ceremony",
    "date": "2027-01-23",
    "start_time": "18:00",
    "end_time": "19:00",
    "badge": "Venue: Seminar Hall",
    "description": "Closing ceremony, Internal & External awards, certificates, and Prize Pool distribution.",
    "display_order": 6,
    "visible": true
  }
]'::jsonb
WHERE timeline_events IS NULL;
