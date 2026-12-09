-- ============================================================================
-- CyRA CTF 1.0 — Award Venue, Coordinator Contacts, Official Discord & Admin Rules/FAQ
-- Safe to run multiple times; editable directly via /k3nsh1n Event Config & Rules Manager.
-- ============================================================================

-- Allow admins to adjust max_team_size cleanly while keeping min >= 1
ALTER TABLE public.event_config
  DROP CONSTRAINT IF EXISTS event_config_max_team_size_check;

ALTER TABLE public.event_config
  ADD CONSTRAINT event_config_max_team_size_check
  CHECK (max_team_size >= min_team_size AND max_team_size <= 10);

ALTER TABLE public.event_config
  ALTER COLUMN award_venue SET DEFAULT 'Seminar Hall';

UPDATE public.event_config
SET award_venue = 'Seminar Hall'
WHERE award_venue = 'Convention Center';

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS discord_invite_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS student_coordinator_1_name TEXT NOT NULL DEFAULT 'Student Coordinator 1 (Update in Admin)',
  ADD COLUMN IF NOT EXISTS student_coordinator_1_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS student_coordinator_1_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS student_coordinator_2_name TEXT NOT NULL DEFAULT 'Student Coordinator 2 (Update in Admin)',
  ADD COLUMN IF NOT EXISTS student_coordinator_2_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS student_coordinator_2_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS staff_coordinator_name TEXT NOT NULL DEFAULT 'Staff Coordinator (Update in Admin)',
  ADD COLUMN IF NOT EXISTS staff_coordinator_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS staff_coordinator_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS flag_format TEXT NOT NULL DEFAULT 'CyRA{...}',
  ADD COLUMN IF NOT EXISTS general_rules JSONB NOT NULL DEFAULT '[
    "Maintain fair play, integrity, and sportsmanship toward all participants and organizers.",
    "Do not attack, probe, or attempt to compromise the CTF platform, registration portal, or other participants'' systems.",
    "Do not share flags, writeups, hints, or solutions with other teams while the competition is live.",
    "Brute-force attacks, denial-of-service (DoS/DDoS), and disruptive high-rate automated scanners against challenge infrastructure are strictly prohibited.",
    "Follow all instructions, clarifications, and announcements issued by the CyRA CTF 1.0 organizing committee.",
    "Any violation of competition rules may result in point deductions, immediate disqualification, and forfeiture of awards."
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS registration_team_rules JSONB NOT NULL DEFAULT '[
    "Teams may consist of 1 to 4 members (including the team leader). No team member may register on more than one team.",
    "Accurate participant names, college details, valid email addresses, and college ID images are required during registration.",
    "Internal college teams (Sree Sakthi Engineering College) and external teams compete in separate classification tracks and prize pools.",
    "Team captains and members are jointly responsible for keeping their assigned CTFd login credentials confidential.",
    "Flags must match the official competition flag format unless an individual challenge states otherwise."
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS round1_rules JSONB NOT NULL DEFAULT '[
    "Round 1 runs online for 24 hours (January 9, 2027 6:00 PM IST – January 10, 2027 6:00 PM IST) in Jeopardy format.",
    "Challenges span Web, PWN, Reverse Engineering (RE), Cryptography, Linux, Forensics, OSINT, Misc, and Threat Intelligence.",
    "Submit flags exactly in the announced format on the CTFd platform before the round timer ends.",
    "Publicly available security tools, debuggers, disassemblers, and scripting are permitted; automated platform flooding and flag hoarding/sharing are prohibited.",
    "Top-performing teams from Round 1 qualify for the offline King of the Hill final."
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS round2_rules JSONB NOT NULL DEFAULT '[
    "Round 2 is an offline King of the Hill (KoTH) competition hosted on campus on January 23, 2027.",
    "Teams compete simultaneously to gain privileged access on target machines, plant their team marker, and hold ownership across timed scoring ticks.",
    "Only registered finalist team members present at the venue may participate on behalf of their squad.",
    "Sabotaging venue network infrastructure, physically tampering with hardware, or interfering with another team''s workstation is prohibited.",
    "Final standings are decided by cumulative KoTH control points; in the event of a tie, earliest peak control / Round 1 rank breaks ties as determined by organizers."
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS scoring_tiebreaking_rules JSONB NOT NULL DEFAULT '[
    "Round 1 uses dynamic or challenge-defined point values awarded upon valid flag submission on the CTFd platform.",
    "Ties on the Jeopardy leaderboard are broken automatically by the earliest timestamp at which the tied score was achieved.",
    "Round 2 (King of the Hill) awards points periodically while a team maintains valid proof of control on a hill target.",
    "If a tie persists in Round 2, organizers resolve placement using cumulative tick tiebreakers and Round 1 qualification score.",
    "Organizer decisions on flag validity, scoring integrity, and tie-breaking are final."
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS faq_items JSONB NOT NULL DEFAULT '[
    {
      "category": "Registration",
      "question": "Who is eligible to participate in CyRA CTF 1.0?",
      "answer": "Students from colleges and institutions may register in the External track. Students of Sree Sakthi Engineering College must register under the Internal track."
    },
    {
      "category": "Team Formation",
      "question": "How many members can be in a team?",
      "answer": "Each team can have a minimum of 1 member (solo participation) and up to a maximum of 4 members."
    },
    {
      "category": "Payments",
      "question": "What is the registration fee and how is it calculated?",
      "answer": "The fee is ₹250 per participant, so total team fees range from ₹250 (1 member) to ₹1,000 (4 members), paid once per team before completing registration."
    },
    {
      "category": "Rounds",
      "question": "How do Round 1 and Round 2 work?",
      "answer": "Round 1 is a 24-hour online Jeopardy CTF (Jan 9–10, 2027) covering Web, PWN, RE, Crypto, Linux, Forensics, OSINT, Misc, and Threat Intelligence. Qualified finalists advance to the offline King of the Hill finale on January 23, 2027."
    },
    {
      "category": "Prizes & Certificates",
      "question": "Are certificates and prizes provided to all tracks?",
      "answer": "Top-performing teams receive cash awards alongside certificates, and certificates are provided to participants. Internal college teams compete in their own dedicated track and separate award pool."
    },
    {
      "category": "Accommodation & Food",
      "question": "Are accommodation and meals provided for the offline final?",
      "answer": "Yes. Outstation finalists traveling for the offline finale receive campus accommodation arrangements, and meals are provided during the finale."
    }
  ]'::jsonb;
