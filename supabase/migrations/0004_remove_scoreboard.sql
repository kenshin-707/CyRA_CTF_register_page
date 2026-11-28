-- ============================================================================
-- CyRA CTF 1.0 — Remove Scoreboard Functionality (Preserving All Participant & Credential Data)
-- ============================================================================

DROP TABLE IF EXISTS public.scoreboard_entries CASCADE;

ALTER TABLE public.event_config
  DROP COLUMN IF EXISTS internal_scoreboard_enabled,
  DROP COLUMN IF EXISTS external_scoreboard_enabled;
