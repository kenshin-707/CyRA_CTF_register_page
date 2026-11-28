# CyRA CTF 1.0 — Full-Stack Registration & Operations Platform

Conducted by the **CyRA Community**, Department of Cyber Security and AI & ML, **Sree Sakthi Engineering College** (January 2027).

> **The Battlefield of Sakura Awaits.** — *Enter. Exploit. Conquer.*

## Architecture Overview

This platform is organized into **two independent frontend applications**, a **shared backend credential/email service**, **shared domain contracts**, and **Supabase PostgreSQL + Storage**:

1. **`/apps/registration`** — Public Registration Website (e.g. `https://cyra-ctf.example.com`)
   - Canvas 2D physical Japanese sumi-e brush calligraphy intro (`CyRA`) with bristle simulation, dry-brush (`kasure`) texture, ink bleed, and Sakura-petal dissolve (`prefers-reduced-motion` aware)
   - `requestAnimationFrame` canvas Sakura particle engine
   - Responsive Light & Dark Sakura-Cyberpunk theme
   - Homepage (Hero, About, January 2027 Timeline & Live Countdown, Prizes, Accommodation, Food)
   - Four-step team registration wizard (Internal/External, 1–4 participants, dynamic forms, ₹250/person fee calculation, replaceable `payment_qr.jpeg`)
   - Zero admin links and zero scoreboard functionality

2. **`/apps/admin`** — Independent Administrator Operations Portal (e.g. `https://cyra-admin.example.com`)
   - Completely isolated dark-first cybersecurity operations dashboard with standalone Supabase Auth login and `admin_users` role verification
   - Ten dedicated modules: **Dashboard Overview**, **Team Registrations**, **Internal Participants**, **External Participants**, **Payment Verification**, **Credential Management**, **Credential Export**, **Email Delivery Status**, **Event Configuration**, and **Admin Settings**

3. **`/services/credential-service`** — Shared Node.js, TypeScript, Express Backend
   - Generates cryptographically secure random passwords (`crypto.randomInt`) per approved participant
   - Encrypts passwords at rest with **AES-256-GCM** and versioned keys (`encryption_key_version`)
   - Delivers registration acknowledgement and credential emails idempotently via **Resend**
   - Tracks `credential_status`, `email_delivery_status`, and `platform_provisioning_status` independently
   - Provides step-up password-authenticated CSV export with mandatory audit logging (`credential_export_audit_logs`)

4. **`/shared`** — Shared TypeScript types, fee constants, and Zod validation schemas

5. **`/supabase`** — PostgreSQL Migrations, RLS Policies, Server-Side RPCs, Private Storage Buckets, and Seeds

## Project Structure

```text
/apps
  /registration           # Public registration frontend (port 5173)
  /admin                  # Independent administrator portal (port 5174)
/services
  /credential-service     # Shared backend service (port 4000)
/shared                   # Shared types, constants, Zod validation
/supabase
  /migrations             # 0001..0004 SQL migrations
  /seed                   # 0001_event_config.sql
  /functions              # Reserved for Supabase Edge Functions
/docs                     # Setup, Resend, Deployment & Credential Export guides
```

## Quick Start

1. Copy `.env.example` values into `apps/registration/.env`, `apps/admin/.env`, and `services/credential-service/.env` (never commit `.env` files).
2. Apply Supabase migrations and seed data (see [`docs/SUPABASE_SETUP.md`](./docs/SUPABASE_SETUP.md)).
3. Configure Resend (see [`docs/RESEND_SETUP.md`](./docs/RESEND_SETUP.md)).
4. Drop your UPI/payment QR image at `apps/registration/public/payment_qr.jpeg`.
5. Run the three services locally:

```bash
# Terminal 1 — Shared Credential & Email Service (port 4000)
cd services/credential-service && npm install && npm run dev

# Terminal 2 — Public Registration Website (port 5173)
cd apps/registration && npm install && npm run dev

# Terminal 3 — Independent Administrator Portal (port 5174)
cd apps/admin && npm install && npm run dev
```

## Verification Commands

```bash
cd services/credential-service && npm run build && npm test
cd apps/registration && npm run build && npm test
cd apps/admin && npm run build
```
