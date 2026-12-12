import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import { requireAdmin } from '../security/auth.js';
import {
  confirmTeamPaymentAndReleaseCredentials,
  getAdminDashboardSummaryData,
  getTeamDetailForAdmin,
  listTeamsPaginatedForAdmin,
  removeParticipantAndData,
  removeTeamAndData,
  reviewTeamPaymentAndRegistration,
} from '../services/adminReviewService.js';
import {
  getLiveDriveMetadataForAdmin,
  getSecureDocumentBinaryForAdmin,
  listAllDocumentsForAdmin,
  listTeamDocumentsPaginatedForAdmin,
  replaceDocumentByAdmin,
  verifyDocumentByAdmin,
} from '../services/documentAdminService.js';
import { healthCheckAppsScript } from '../services/googleAppsScriptService.js';
import {
  getCentralizedRegistrationStatus,
  MAX_PARTICIPANT_CAPACITY,
} from '../services/registrationService.js';
import {
  sortAndNormalizeTimelineEvents,
  timelineUpdatePayloadSchema,
} from '../lib/timelineConfig.js';

export const adminRouter = Router();

adminRouter.post(
  '/event-config/toggle-registration',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          registrationOpen: z.boolean(),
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

      const centralBefore = await getCentralizedRegistrationStatus();

      if (body.registrationOpen) {
        const deadlineMs = Date.parse(String(cfg.registration_closes_at));
        if (Number.isFinite(deadlineMs) && Date.now() > deadlineMs) {
          res.status(400).json({
            error:
              'Cannot reopen registration: registration deadline has already passed. Extend registration_closes_at first.',
          });
          return;
        }
        if (centralBefore.raw_total_participants >= MAX_PARTICIPANT_CAPACITY) {
          res.status(400).json({
            error: `Cannot reopen registration: participant capacity limit (${MAX_PARTICIPANT_CAPACITY.toLocaleString()}) has already been reached.`,
          });
          return;
        }
      }

      const now = new Date().toISOString();
      const fullPatch = body.registrationOpen
        ? {
            registration_open: true,
            closure_reason: 'open',
            closed_at: null,
            closed_by: null,
          }
        : {
            registration_open: false,
            closure_reason: 'manual_closed',
            closed_at: now,
            closed_by: req.admin!.id,
          };

      let { data: updated, error: updErr } = await supabase
        .from('event_config')
        .update(fullPatch)
        .eq('id', cfg.id)
        .select('*')
        .single();

      if (updErr && /closure_reason|closed_at|closed_by/i.test(updErr.message)) {
        const fallback = await supabase
          .from('event_config')
          .update({ registration_open: body.registrationOpen })
          .eq('id', cfg.id)
          .select('*')
          .single();
        updated = fallback.data;
        updErr = fallback.error;
      }

      if (updErr || !updated) {
        throw new Error(`Failed to toggle registration status: ${updErr?.message ?? 'Unknown'}`);
      }

      await recordAdminAuditLog({
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: body.registrationOpen
          ? 'event_config.registration_opened'
          : 'event_config.registration_manually_closed',
        targetType: 'event_config',
        targetId: String(cfg.id),
        details: {
          previous_registration_open: cfg.registration_open,
          registration_open: body.registrationOpen,
          closure_reason: body.registrationOpen ? 'open' : 'manual_closed',
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      const registrationState = await getCentralizedRegistrationStatus();
      res.json({ config: updated, registration_state: registrationState });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/event-config/toggle-outgoing-emails',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          enabled: z.boolean(),
        })
        .parse(req.body ?? {});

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

      const { data: updated, error: updErr } = await supabase
        .from('event_config')
        .update({ outgoing_emails_enabled: body.enabled })
        .eq('id', cfg.id)
        .select('*')
        .single();

      if (updErr || !updated) {
        if (updErr && /outgoing_emails_enabled|schema cache/i.test(updErr.message)) {
          res.status(400).json({
            error:
              'Database migration 0012 (outgoing_emails_enabled) is required. Run supabase/migrations/0012_two_stage_closure_and_perf.sql in Supabase SQL Editor (and run NOTIFY pgrst, \'reload schema\';).',
          });
          return;
        }
        throw new Error(`Failed to update outgoing email switch: ${updErr?.message ?? 'Unknown'}`);
      }

      await recordAdminAuditLog({
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: body.enabled
          ? 'event_config.outgoing_emails_enabled'
          : 'event_config.outgoing_emails_paused',
        targetType: 'event_config',
        targetId: String(cfg.id),
        details: { outgoing_emails_enabled: body.enabled },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({
        outgoing_emails_enabled: Boolean((updated as { outgoing_emails_enabled?: boolean }).outgoing_emails_enabled),
        config: updated,
      });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/event-config',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
    try {
      const body = z
        .object({
          registration_open: z.boolean().optional(),
          outgoing_emails_enabled: z.boolean().optional(),
          registration_closes_at: z.string().optional(),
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

      const patch: Record<string, unknown> = { ...body };
      const nextClosesAt = String(body.registration_closes_at ?? cfg.registration_closes_at);
      if (body.registration_open === true) {
        const deadlineMs = Date.parse(nextClosesAt);
        if (Number.isFinite(deadlineMs) && Date.now() > deadlineMs) {
          res.status(400).json({
            error: 'Cannot reopen registration when registration_closes_at is already in the past.',
          });
          return;
        }
        const central = await getCentralizedRegistrationStatus();
        if (central.raw_total_participants >= MAX_PARTICIPANT_CAPACITY) {
          res.status(400).json({
            error: 'Cannot reopen registration: maximum participant capacity has already been reached.',
          });
          return;
        }
        patch.closure_reason = 'open';
        patch.closed_at = null;
        patch.closed_by = null;
      } else if (body.registration_open === false && cfg.registration_open === true) {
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

      await recordAdminAuditLog({
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: 'event_config.updated',
        targetType: 'event_config',
        targetId: String(cfg.id),
        details: { updated_fields: Object.keys(body) },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({ config: updated });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get(
  '/timeline',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (_req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data: cfg, error } = await supabase
        .from('event_config')
        .select('id, timeline_events, timeline_updated_at')
        .limit(1)
        .maybeSingle();

      if (error && !/timeline_events|timeline_updated_at/i.test(error.message)) {
        throw new Error(`Failed to load timeline configuration: ${error.message}`);
      }

      const row = (cfg as {
        timeline_events?: unknown;
        timeline_updated_at?: string | null;
      } | null) ?? null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        events: sortAndNormalizeTimelineEvents(row?.timeline_events),
        updated_at: row?.timeline_updated_at ?? null,
      });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.patch(
  '/timeline',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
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
      // Update strictly timeline display fields only; never alter registration_open,
      // closure_reason, or centralized deadline enforcement here.
      const { data: updated, error: updErr } = await supabase
        .from('event_config')
        .update({
          timeline_events: normalizedEvents,
          timeline_updated_at: nowIso,
          timeline_updated_by: req.admin!.id,
        })
        .eq('id', cfg.id)
        .select('id, timeline_events, timeline_updated_at')
        .single();

      if (updErr) {
        if (/timeline_events|timeline_updated_at|timeline_updated_by/i.test(updErr.message)) {
          res.status(400).json({
            error:
              'Timeline columns are missing on event_config. Apply supabase/migrations/0013_timeline_management.sql in Supabase first.',
          });
          return;
        }
        throw new Error(`Failed to update timeline configuration: ${updErr.message}`);
      }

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
        events: sortAndNormalizeTimelineEvents(
          (updated as { timeline_events?: unknown }).timeline_events
        ),
        updated_at: (updated as { timeline_updated_at?: string | null }).timeline_updated_at ?? nowIso,
      });
    } catch (err) {
      if (err instanceof z.ZodError) {
        res.status(400).json({
          error: err.errors.map((issue) => issue.message).join('; '),
        });
        return;
      }
      next(err);
    }
  }
);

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
  }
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
  }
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
  }
);

adminRouter.post(
  '/teams/:teamId/confirm-payment',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const teamId = z.string().uuid().parse(req.params.teamId);
      const body = z
        .object({
          notes: z.string().max(500).optional(),
        })
        .parse(req.body ?? {});

      const result = await confirmTeamPaymentAndReleaseCredentials({
        teamId,
        notes: body.notes,
        admin: req.admin!,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json(result);
    } catch (err) {
      if (err instanceof Error && /(cannot confirm|not found)/i.test(err.message)) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
});

adminRouter.post(
  '/teams/:teamId/review',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const teamId = z.string().uuid().parse(req.params.teamId);
      const body = z
        .object({
          paymentStatus: z.enum(['pending_verification', 'approved', 'rejected']),
          registrationStatus: z.enum(['pending_verification', 'approved', 'rejected']),
          notes: z.string().max(500).optional(),
        })
        .parse(req.body);

      const result = await reviewTeamPaymentAndRegistration({
        teamId,
        paymentStatus: body.paymentStatus,
        registrationStatus: body.registrationStatus,
        notes: body.notes,
        admin: req.admin!,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json(result);
    } catch (err) {
      if (err instanceof Error && /(cannot be approved|not found)/i.test(err.message)) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

adminRouter.delete(
  '/teams/:teamId',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
    try {
      const teamId = z.string().uuid().parse(req.params.teamId);
      const result = await removeTeamAndData({
        teamId,
        admin: req.admin!,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json(result);
    } catch (err) {
      if (err instanceof Error && /not found/i.test(err.message)) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

adminRouter.delete(
  '/participants/:participantId',
  requireAdmin(['super_admin', 'admin']),
  async (req, res, next) => {
    try {
      const participantId = z.string().uuid().parse(req.params.participantId);
      const result = await removeParticipantAndData({
        participantId,
        admin: req.admin!,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json(result);
    } catch (err) {
      if (err instanceof Error && /not found/i.test(err.message)) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

adminRouter.get(
  '/documents/apps-script-health',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (_req, res, next) => {
    try {
      const health = await healthCheckAppsScript();
      res.json(health);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get(
  '/documents/vault',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const query = z
        .object({
          page: z.coerce.number().int().min(1).max(500).default(1),
          pageSize: z.coerce.number().int().min(1).max(50).default(15),
          search: z.string().trim().max(120).optional(),
          documentType: z.string().optional(),
          verificationStatus: z.string().optional(),
        })
        .parse(req.query);

      const vault = await listTeamDocumentsPaginatedForAdmin(query);
      res.setHeader('Cache-Control', 'no-store');
      res.json(vault);
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get(
  '/documents',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const teamId =
        typeof req.query.teamId === 'string' && req.query.teamId
          ? z.string().uuid().parse(req.query.teamId)
          : undefined;
      const documentType =
        typeof req.query.documentType === 'string' ? req.query.documentType : undefined;
      const verificationStatus =
        typeof req.query.verificationStatus === 'string'
          ? req.query.verificationStatus
          : undefined;

      const documents = await listAllDocumentsForAdmin({
        teamId,
        documentType,
        verificationStatus,
      });
      res.json({ documents });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get(
  '/documents/:docId/metadata',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const docId = z.string().uuid().parse(req.params.docId);
      const metadata = await getLiveDriveMetadataForAdmin(docId);
      res.json({ metadata });
    } catch (err) {
      if (err instanceof Error && /not found/i.test(err.message)) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

adminRouter.get(
  '/documents/:docId/content',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const docId = z.string().uuid().parse(req.params.docId);
      const download = req.query.download === '1' || req.query.download === 'true';

      const fileData = await getSecureDocumentBinaryForAdmin({
        documentId: docId,
        admin: req.admin!,
        download,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      const disposition = download ? 'attachment' : 'inline';
      res.setHeader('Content-Type', fileData.mimeType);
      res.setHeader(
        'Content-Disposition',
        `${disposition}; filename="${fileData.fileName.replace(/"/g, '')}"`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(fileData.buffer);
    } catch (err) {
      if (err instanceof Error && /not found/i.test(err.message)) {
        res.status(404).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

adminRouter.patch(
  '/documents/:docId/verify',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const docId = z.string().uuid().parse(req.params.docId);
      const body = z
        .object({
          status: z.enum(['pending', 'verified', 'rejected']),
          notes: z.string().max(500).optional(),
        })
        .parse(req.body);

      const updated = await verifyDocumentByAdmin({
        documentId: docId,
        status: body.status,
        notes: body.notes,
        admin: req.admin!,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });
      res.json({ document: updated });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post(
  '/documents/:docId/replace',
  requireAdmin(['super_admin', 'admin']),
  uploadMiddleware.single('file'),
  async (req, res, next) => {
    try {
      const docId = z.string().uuid().parse(req.params.docId);
      const body = z
        .object({
          reason: z.string().trim().min(3, 'Replacement audit reason is required').max(300),
        })
        .parse(req.body ?? {});

      if (!req.file) {
        res.status(400).json({ error: 'Replacement file is required in "file" multipart field' });
        return;
      }

      const document = await replaceDocumentByAdmin({
        documentId: docId,
        fileBuffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalName: req.file.originalname,
        reason: body.reason,
        admin: req.admin!,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.status(201).json({ document });
    } catch (err) {
      if (
        err instanceof Error &&
        /(unsupported|binary signature|exceeds|not found|disallowed|empty|limit)/i.test(err.message)
      ) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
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
  }
);
