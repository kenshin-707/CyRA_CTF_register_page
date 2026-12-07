-- ============================================================================
-- CyRA CTF 1.0 — Organizer Contact Details on event_config
-- Safe to run multiple times; editable directly via /k3nsh1n Event Config.
-- ============================================================================

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS contact_email TEXT NOT NULL DEFAULT 'contact.cyra.ctf@gmail.com',
  ADD COLUMN IF NOT EXISTS contact_phone TEXT DEFAULT '';
