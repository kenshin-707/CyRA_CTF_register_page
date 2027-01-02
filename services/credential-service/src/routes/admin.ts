import { sessionStore, sessionDigest } from '../security/auth.js';
import { invalidatePublicEvent } from '../services/publicEvent.js';
import { projectedEvents, schedulePatch } from '../lib/schedule.js';
import { freshSchema } from '../config/schema.js';
import { Router } from 'express';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import { requireAdmin } from '../security/auth.js';
import {
  getAdminDashboardSummaryData,
  getTeamDetailForAdmin,
  listTeamsPaginatedForAdmin,
} from '../services/adminReviewService.js';
import {
  getCentralizedRegistrationStatus,
  MAX_PARTICIPANT_CAPACITY,
} from '../services/registrationService.js';
import {
  sortAndNormalizeTimelineEvents,
  timelineUpdatePayloadSchema,
} from '../lib/timelineConfig.js';

export const adminRouter = Router();

adminRouter.patch(
  '/event-config',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          registration_open: z.boolean().optional(),
          outgoing_emails_enabled: z.boolean().optional(),
          award_venue: z.string().trim().min(1).max(200).optional(),
          payment_qr_path: z.string().trim().min(1).max(300).optional(),
          payment_upi_id: z.string().max(120).nullable().optional(),
          payment_instructions: z.string().max(1000).nullable().optional(),
          ctf_platform_url: z.string().max(300).nullable().optional(),
          contact_email: z.string().max(200).nullable().optional(),
          contact_phone: z.string().max(200).nullable().optional(),
          discord_invite_url: z.string().max(300).nullable().optional(),
          student_coordinator_1_name: z.string().max(200).nullable().optional(),
          student_coordinator_1_phone: z.string().max(100).nullable().optional(),
          student_coordinator_1_email: z.string().max(200).nullable().optional(),
          student_coordinator_2_name: z.string().max(200).nullable().optional(),
          student_coordinator_2_phone: z.string().max(100).nullable().optional(),
          student_coordinator_2_email: z.string().max(200).nullable().optional(),
          staff_coordinator_name: z.string().max(200).nullable().optional(),
          staff_coordinator_phone: z.string().max(100).nullable().optional(),
          staff_coordinator_email: z.string().max(200).nullable().optional(),
        })
        .parse(req.body ?? {});

      const supabase = getSupabaseAdmin();
      const { data: cfg, error: cfgErr } = await supabase
        .from('event_config')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (cfgErr || !cfg) {
        res.status(404).json({ error: 'Event configuration record not found' });
        return;
      }

      if (body.outgoing_emails_enabled) {
        res
          .status(403)
          .json({ error: 'Manage outgoing email delivery in the Email Delivery module.' });
        return;
      }
      const patch: Record<string, unknown> = { ...body };
      if (freshSchema()) {
        delete patch.payment_instructions;
        delete patch.payment_qr_path;
        delete patch.payment_upi_id;
      }
      if (body.registration_open === true) {
        const deadlineMs = Date.parse(String(cfg.registration_closes_at ?? ''));
        if (Number.isFinite(deadlineMs) && Date.now() > deadlineMs) {
          res.status(409).json({
            error: 'Cannot open registration: the registration deadline has already passed.',
          });
          return;
        }
        const live = await getCentralizedRegistrationStatus();
        if (live.raw_total_participants >= MAX_PARTICIPANT_CAPACITY) {
          res.status(409).json({
            error: `Cannot open registration: maximum capacity (${MAX_PARTICIPANT_CAPACITY.toLocaleString()} participants) has been reached.`,
          });
          return;
        }
        patch.registration_open = true;
        patch.closure_reason = 'open';
        patch.closed_at = null;
        patch.closed_by = null;
      } else if (body.registration_open === false) {
        patch.registration_open = false;
        patch.closure_reason = 'manual_closed';
        patch.closed_at = new Date().toISOString();
        patch.closed_by = req.admin!.id;
      }

      const { data: updated, error: updErr } = await supabase
        .from('event_config')
        .update(patch)
        .eq('id', cfg.id)
        .select('*')
        .single();

      if (updErr || !updated) {
        throw new Error(`Failed to update event configuration: ${updErr?.message ?? 'Unknown'}`);
      }

      invalidatePublicEvent();
      const registrationState =
        body.registration_open !== undefined ? await getCentralizedRegistrationStatus() : undefined;
      await recordAdminAuditLog({
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action:
          body.registration_open === true
            ? 'event_config.registration_opened'
            : body.registration_open === false
              ? 'event_config.registration_closed'
              : 'event_config.updated',
        targetType: 'event_config',
        targetId: String(cfg.id),
        details: { updated_fields: Object.keys(body) },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        config: updated,
        ...(registrationState ? { registration_state: registrationState } : {}),
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.get(
  '/timeline',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (_req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data: cfg, error } = await supabase
        .from('event_config')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error && !/timeline_events|timeline_updated_at/i.test(error.message)) {
        throw new Error(`Failed to load timeline configuration: ${error.message}`);
      }

      const row =
        (cfg as {
          timeline_events?: unknown;
          timeline_updated_at?: string | null;
        } | null) ?? null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        events: projectedEvents(row ?? {}),
        updated_at: row?.timeline_updated_at ?? null,
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.patch('/timeline', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const body = timelineUpdatePayloadSchema.parse(req.body ?? {});
    const normalizedEvents = sortAndNormalizeTimelineEvents(body.events);

    const supabase = getSupabaseAdmin();
    const { data: cfg, error: cfgErr } = await supabase
      .from('event_config')
      .select('id')
      .limit(1)
      .maybeSingle();

    if (cfgErr || !cfg) {
      res.status(404).json({ error: 'Event configuration record not found' });
      return;
    }

    const nowIso = new Date().toISOString();
    // Save presentation metadata and canonical times atomically. Keep operational locks intact.
    const { data: updated, error: updErr } = await supabase
      .from('event_config')
      .update({
        ...schedulePatch(normalizedEvents),
        timeline_updated_at: nowIso,
        timeline_updated_by: req.admin!.id,
      })
      .eq('id', cfg.id)
      .select('*')
      .single();

    if (updErr) {
      if (
        /registration_opens_at|timeline_events|timeline_updated_at|timeline_updated_by/i.test(
          updErr.message,
        )
      ) {
        res.status(400).json({
          error: freshSchema()
            ? 'Apply supabase/updates/0001_event_schedule.sql before saving the schedule.'
            : 'Timeline columns are missing on event_config. Apply supabase/migrations/0013_timeline_management.sql in Supabase first.',
        });
        return;
      }
      throw new Error(`Failed to update timeline configuration: ${updErr.message}`);
    }

    invalidatePublicEvent();
    await recordAdminAuditLog({
      actorId: req.admin!.id,
      actorEmail: req.admin!.email,
      action: 'event_config.timeline_updated',
      targetType: 'event_config',
      targetId: String(cfg.id),
      details: {
        events: normalizedEvents.map((ev) => ({
          key: ev.key,
          date: ev.date,
          start_time: ev.start_time,
          end_time: ev.end_time,
          display_order: ev.display_order,
          visible: ev.visible,
        })),
      },
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.json({
      events: projectedEvents(updated),
      revision: Date.parse(updated.updated_at),
      updated_at:
        (updated as { timeline_updated_at?: string | null }).timeline_updated_at ?? nowIso,
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: err.issues.map((issue) => issue.message).join('; '),
      });
      return;
    }
    next(err);
  }
});

adminRouter.get(
  '/dashboard-summary',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (_req, res, next) => {
    try {
      const data = await getAdminDashboardSummaryData();
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.get(
  '/teams',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const query = z
        .object({
          category: z.enum(['internal', 'external']).optional(),
          registrationStatus: z.enum(['pending_verification', 'approved', 'rejected']).optional(),
          paymentStatus: z.enum(['pending_verification', 'approved', 'rejected']).optional(),
          search: z.string().trim().max(120).optional(),
          page: z.coerce.number().int().min(1).max(500).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(20),
        })
        .parse(req.query);

      const data = await listTeamsPaginatedForAdmin(query);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.get(
  '/teams/:teamId',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const teamId = z.string().uuid().parse(req.params.teamId);
      const detail = await getTeamDetailForAdmin(teamId);
      res.setHeader('Cache-Control', 'no-store');
      res.json(detail);
    } catch (err) {
      if (err instanceof Error && /not found/i.test(err.message)) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  },
);

adminRouter.get(
  '/audit-logs',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const query = z
        .object({
          page: z.coerce.number().int().min(1).max(500).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(25),
        })
        .parse(req.query);

      const from = (query.page - 1) * query.pageSize;
      const to = from + query.pageSize - 1;
      const supabase = getSupabaseAdmin();
      const { data, error, count } = await supabase
        .from('admin_audit_logs')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) {
        throw new Error(`Failed to fetch audit logs: ${error.message}`);
      }
      const total = count ?? 0;
      res.json({
        logs: data ?? [],
        total,
        page: query.page,
        pageSize: query.pageSize,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      });
    } catch (err) {
      next(err);
    }
  },
);

adminRouter.get(
  '/event-config',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (_req, res, next) => {
    try {
      const { data, error } = await getSupabaseAdmin()
        .from('event_config')
        .select('*')
        .limit(1)
        .single();
      if (error) throw error;
      res.json({ config: data });
    } catch (e) {
      next(e);
    }
  },
);
adminRouter.get('/users', requireAdmin(['super_admin']), async (_req, res, next) => {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from('admin_users')
      .select('id,email,full_name,role,is_active,created_at')
      .order('created_at');
    if (error) throw error;
    res.json({ users: data });
  } catch (e) {
    next(e);
  }
});
adminRouter.patch('/users/:id/active', requireAdmin(['super_admin']), async (req, res, next) => {
  try {
    const target = z.string().uuid().parse(req.params.id);
    const input = z.object({ active: z.boolean() }).strict().parse(req.body);
    if (!(await sessionStore('active', sessionDigest(req), { target, ...input }))) {
      res.status(403).json({ error: 'Account change denied. Check the selected account.' });
      return;
    }
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});
adminRouter.post(
  '/teams/export',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const { category } = z
        .object({ category: z.enum(['internal', 'external']).optional() })
        .strict()
        .parse(req.body);
      const rows = [];
      const db = getSupabaseAdmin();
      for (;;) {
        let query = db
          .from('teams')
          .select(
            'registration_reference,team_name,team_category,transaction_id,expected_amount_inr,upload_status,payment_status,registration_status,created_at,participants!participants_team_id_fkey(college_name,participant_order,full_name,ctf_username,is_leader,email,phone_number)',
          )
          .order('created_at', { ascending: false })
          .order('id')
          .range(rows.length, rows.length + 499);
        if (category) query = query.eq('team_category', category);
        const { data, error } = await query;
        if (error || !data) throw Error();
        if (!data.length) break;
        rows.push(...data);
        if (rows.length > 2003) throw Error();
      }
      await recordAdminAuditLog({
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: 'roster.export',
        targetType: 'teams',
        details: { category, count: rows.length },
      });
      res.json({ teams: rows });
    } catch (e) {
      next(e);
    }
  },
);
