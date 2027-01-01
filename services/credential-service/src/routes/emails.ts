import { Router } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { requireAdmin } from '../security/auth.js';
import { getEnv } from '../config/env.js';
import { getSupabaseAdmin } from '../config/supabase.js';
import { recordAdminAuditLog } from '../security/audit.js';
import {
  getEmailQueueSummary,
  inspectConfirmation,
  listEmailQueueAuditRecords,
  processEmailQueue,
  requeueFailedEmails,
} from '../services/emailQueueService.js';

export const emailsRouter = Router();
const operator = requireAdmin(['super_admin', 'admin']);

emailsRouter.post('/tick', async (req, res, next) => {
  try {
    const { queueWorkerSecret: key, mailRelay } = getEnv();
    const auth = req.get('authorization') || '';
    if (
      !mailRelay ||
      !key ||
      !/^[a-f0-9]{64}$/.test(key) ||
      !/^Bearer [a-f0-9]{64}$/.test(auth) ||
      !timingSafeEqual(Buffer.from(auth.slice(7)), Buffer.from(key))
    ) {
      res.sendStatus(403);
      return;
    }
    await processEmailQueue();
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

for (const action of ['switch', 'run', 'retry', 'inspect']) {
  emailsRouter.post('/' + action, operator, async (req, res, next) => {
    try {
      const admin = req.admin!;
      const audit = (details: Record<string, unknown>) =>
        recordAdminAuditLog({
          actorId: admin.id,
          actorEmail: admin.email,
          action: 'mail.' + action,
          targetType: 'email_queue',
          details,
        });
      if (action === 'switch') {
        const { enabled } = z.object({ enabled: z.boolean() }).strict().parse(req.body);
        if (enabled && (await getEmailQueueSummary()).relay_health !== 'healthy') {
          res.status(409).json({ error: 'Configure and verify the relay before enabling delivery.' });
          return;
        }
        await audit({ enabled });
        const db = getSupabaseAdmin();
        const cfg = await db.from('event_config').select('id').single();
        if (cfg.error || !cfg.data) throw Error('Configuration unavailable');
        const { error } = await db
          .from('event_config')
          .update({ outgoing_emails_enabled: enabled })
          .eq('id', cfg.data.id)
          .select('id')
          .single();
        if (error) throw Error('Switch unavailable');
        res.json({ outgoing_emails_enabled: enabled });
        return;
      }
      if (action === 'inspect') {
        const { id } = z.object({ id: z.string().uuid() }).strict().parse(req.body);
        await audit({ id });
        res.json(await inspectConfirmation(id));
        return;
      }
      z.object({}).strict().parse(req.body);
      await audit({});
      if (action === 'retry') {
        res.json(await requeueFailedEmails());
        return;
      }
      const result = await processEmailQueue(1);
      res.json({ ...result, summary: await getEmailQueueSummary() });
    } catch (e) {
      next(e);
    }
  });
}
emailsRouter.get(
  '/queue-stats',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (_req, res, next) => {
    try {
      const summary = await getEmailQueueSummary();
      res.json(summary);
    } catch (err) {
      next(err);
    }
  },
);
emailsRouter.get(
  '/audit',
  requireAdmin(['super_admin', 'admin', 'reviewer']),
  async (req, res, next) => {
    try {
      const query = z
        .object({
          page: z.coerce.number().int().min(1).max(500).default(1),
          pageSize: z.coerce.number().int().min(1).max(100).default(25),
          status: z
            .enum(['all', 'queued', 'processing', 'sent', 'failed', 'deferred', 'uncertain'])
            .default('all'),
          emailType: z.enum(['all', 'registration_acknowledgement', 'ctf_credentials']).default('all'),
        })
        .parse(req.query);

      const result = await listEmailQueueAuditRecords(query);
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);
