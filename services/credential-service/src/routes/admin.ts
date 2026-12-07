import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import { requireAdmin } from '../security/auth.js';
import {
  removeParticipantAndData,
  removeTeamAndData,
  reviewTeamPaymentAndRegistration,
} from '../services/adminReviewService.js';
import {
  getLiveDriveMetadataForAdmin,
  getSecureDocumentBinaryForAdmin,
  listAllDocumentsForAdmin,
  replaceDocumentByAdmin,
  verifyDocumentByAdmin,
} from '../services/documentAdminService.js';
import { healthCheckAppsScript } from '../services/googleAppsScriptService.js';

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
        .select('id, registration_open')
        .limit(1)
        .maybeSingle();

      if (cfgErr || !cfg) {
        res.status(404).json({ error: 'Event configuration record not found' });
        return;
      }

      const { data: updated, error: updErr } = await supabase
        .from('event_config')
        .update({ registration_open: body.registrationOpen })
        .eq('id', cfg.id)
        .select('*')
        .single();

      if (updErr || !updated) {
        throw new Error(`Failed to toggle registration status: ${updErr?.message ?? 'Unknown'}`);
      }

      await recordAdminAuditLog({
        actorId: req.admin!.id,
        actorEmail: req.admin!.email,
        action: 'event_config.registration_toggled',
        targetType: 'event_config',
        targetId: String(cfg.id),
        details: {
          previous_registration_open: cfg.registration_open,
          registration_open: body.registrationOpen,
        },
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
      });

      res.json({ config: updated });
    } catch (err) {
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
  async (_req, res, next) => {
    try {
      const supabase = getSupabaseAdmin();
      const { data, error } = await supabase
        .from('admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) {
        throw new Error(`Failed to fetch audit logs: ${error.message}`);
      }
      res.json({ logs: data ?? [] });
    } catch (err) {
      next(err);
    }
  }
);
