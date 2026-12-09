import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, verifyAdminStepUpPassword } from '../security/auth.js';
import {
  exportCredentialsCsv,
  generateCredentialsForApprovedParticipants,
  listCredentialStatusesSafe,
  revealCredentialsForAdmin,
  sendCredentialEmails,
  updatePlatformProvisioningStatus,
} from '../services/credentialService.js';

export const credentialsRouter = Router();

const scopeSchema = z.object({
  teamId: z.string().uuid().optional(),
  participantIds: z.array(z.string().uuid()).optional(),
});

credentialsRouter.get('/statuses', requireAdmin(['super_admin', 'admin', 'reviewer']), async (req, res, next) => {
  try {
    const query = z
      .object({
        category: z.enum(['internal', 'external']).optional(),
        search: z.string().trim().max(120).optional(),
        emailStatus: z.enum(['pending', 'email_sent', 'email_failed']).optional(),
        provisioningStatus: z
          .enum(['platform_account_pending', 'platform_account_provisioned'])
          .optional(),
        page: z.coerce.number().int().min(1).max(500).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
      })
      .parse(req.query);

    const result = await listCredentialStatusesSafe(query);
    res.json({ credentials: result.items, ...result });
  } catch (err) {
    next(err);
  }
});

credentialsRouter.post('/generate', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const parsed = scopeSchema.parse(req.body ?? {});
    const result = await generateCredentialsForApprovedParticipants({
      ...parsed,
      admin: req.admin,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

credentialsRouter.post('/send-emails', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const parsed = scopeSchema
      .extend({
        mode: z.enum(['pending_only', 'retry_failed', 'all_unsent']).optional(),
      })
      .parse(req.body ?? {});
    const result = await sendCredentialEmails({
      ...parsed,
      admin: req.admin,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

credentialsRouter.post('/retry-failed', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const parsed = scopeSchema.parse(req.body ?? {});
    const result = await sendCredentialEmails({
      ...parsed,
      mode: 'retry_failed',
      admin: req.admin,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

credentialsRouter.patch('/provisioning', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const body = z
      .object({
        credentialIds: z.array(z.string().uuid()).min(1),
        status: z.enum(['platform_account_pending', 'platform_account_provisioned']),
      })
      .parse(req.body);

    const result = await updatePlatformProvisioningStatus({
      credentialIds: body.credentialIds,
      status: body.status,
      adminId: req.admin!.id,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

credentialsRouter.post('/export-csv', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const body = z
      .object({
        confirmExport: z.literal(true),
        reason: z.string().trim().min(5, 'An export justification (min 5 chars) is required'),
        adminPassword: z.string().min(6, 'Administrator password re-verification is required'),
        category: z.enum(['internal', 'external']).optional(),
      })
      .parse(req.body);

    const passwordValid = await verifyAdminStepUpPassword(req.admin!.email, body.adminPassword);
    if (!passwordValid) {
      res.status(403).json({ error: 'Step-up authentication failed: invalid administrator password' });
      return;
    }

    const { csv, recordCount } = await exportCredentialsCsv({
      admin: req.admin!,
      reason: body.reason,
      category: body.category,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    const filename = `cyra-ctf-1.0-credentials-${body.category ?? 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Export-Record-Count', String(recordCount));
    res.setHeader('Cache-Control', 'no-store');
    res.send(csv);
  } catch (err) {
    next(err);
  }
});

credentialsRouter.post('/reveal', requireAdmin(['super_admin', 'admin']), async (req, res, next) => {
  try {
    const body = z
      .object({
        adminPassword: z.string().min(6, 'Administrator password re-verification is required'),
        credentialIds: z.array(z.string().uuid()).min(1).optional(),
        category: z.enum(['internal', 'external']).optional(),
      })
      .parse(req.body ?? {});

    const passwordValid = await verifyAdminStepUpPassword(req.admin!.email, body.adminPassword);
    if (!passwordValid) {
      res.status(403).json({ error: 'Step-up authentication failed: invalid administrator password' });
      return;
    }

    const revealed = await revealCredentialsForAdmin({
      admin: req.admin!,
      credentialIds: body.credentialIds,
      category: body.category,
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({ credentials: revealed });
  } catch (err) {
    next(err);
  }
});
