import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAdminOrQueueSecret } from '../security/auth.js';
import {
  enqueueAcknowledgementEmail,
  getEmailQueueSummary,
  listEmailQueueAuditRecords,
  processEmailQueue,
  requeueFailedEmails,
} from '../services/emailQueueService.js';

export const emailsRouter = Router();

/**
 * Public post-registration confirmation email trigger.
 * Enqueues idempotently and sends immediately only while within the 90/day Resend quota.
 */
emailsRouter.post('/acknowledgement', async (req, res, next) => {
  try {
    const body = z
      .object({
        teamId: z.string().uuid(),
        registrationReference: z.string().min(6),
      })
      .parse(req.body);

    const result = await enqueueAcknowledgementEmail(body);
    res.json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'Matching registration not found') {
      res.status(404).json({ error: err.message });
      return;
    }
    next(err);
  }
});

/**
 * Worker endpoint for GCP Cloud Scheduler or Admin manual flush.
 * Claims and dispatches up to `batchSize` queued emails without exceeding 90/day.
 */
emailsRouter.post('/process-queue', requireAdminOrQueueSecret, async (req, res, next) => {
  try {
    const body = z
      .object({
        batchSize: z.coerce.number().int().min(1).max(90).default(25),
      })
      .parse(req.body ?? {});

    const result = await processEmailQueue(body.batchSize);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

emailsRouter.get('/queue-stats', requireAdmin(['super_admin', 'admin', 'reviewer']), async (_req, res, next) => {
  try {
    const summary = await getEmailQueueSummary();
    res.json(summary);
  } catch (err) {
    next(err);
  }
});

emailsRouter.post('/requeue-failed', requireAdmin(['super_admin', 'admin']), async (_req, res, next) => {
  try {
    const result = await requeueFailedEmails();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

emailsRouter.get('/audit', requireAdmin(['super_admin', 'admin', 'reviewer']), async (req, res, next) => {
  try {
    const query = z
      .object({
        page: z.coerce.number().int().min(1).max(500).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
        status: z.enum(['all', 'queued', 'processing', 'sent', 'failed']).default('all'),
        emailType: z.enum(['all', 'registration_acknowledgement', 'ctf_credentials']).default('all'),
      })
      .parse(req.query);

    const result = await listEmailQueueAuditRecords(query);
    res.setHeader('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    next(err);
  }
});
