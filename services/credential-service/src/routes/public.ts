import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  checkRegistrationAvailability,
  finalizeTeamRegistration,
  getPublicRegistrationStats,
  initTeamRegistration,
  uploadTeamDocument,
} from '../services/registrationService.js';

export const publicRouter = Router();

publicRouter.get('/stats', async (_req, res, next) => {
  try {
    const stats = await getPublicRegistrationStats();
    res.setHeader('Cache-Control', 'no-store');
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB ceiling; tighter Apps Script limit checked in validateUploadedFileBuffer
    files: 1,
  },
});

publicRouter.post('/check-availability', async (req, res, next) => {
  try {
    const body = z
      .object({
        teamName: z.string().optional(),
        usernames: z.array(z.string()).optional(),
        emails: z.array(z.string()).optional(),
        transactionId: z.string().optional(),
      })
      .parse(req.body ?? {});

    const result = await checkRegistrationAvailability(body);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

publicRouter.post('/registrations/init', async (req, res, next) => {
  try {
    const participantSchema = z.object({
      full_name: z.string().trim().min(2),
      ctf_username: z
        .string()
        .trim()
        .min(3)
        .max(32)
        .regex(/^[a-zA-Z0-9_-]+$/),
      college_name: z.string().trim().min(3),
      phone_number: z.string().trim().min(10).max(20),
      email: z.string().trim().email(),
      is_leader: z.boolean(),
    });

    const body = z
      .object({
        idempotencyKey: z.string().trim().min(8).max(120),
        teamName: z.string().trim().min(2),
        teamCategory: z.enum(['internal', 'external']),
        collegeName: z.string().trim().min(3),
        transactionId: z.string().trim().min(5),
        participants: z.array(participantSchema).min(1).max(4),
      })
      .parse(req.body);

    const result = await initTeamRegistration(body);
    res.status(result.resumed ? 200 : 201).json(result);
  } catch (err) {
    if (
      err instanceof Error &&
      /(already registered|already been submitted|closed|between|leader|duplicate|missing|capacity)/i.test(
        err.message
      )
    ) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  }
});

publicRouter.post(
  '/registrations/:teamId/documents',
  uploadMiddleware.single('file'),
  async (req, res, next) => {
    try {
      const teamId = z.string().uuid().parse(req.params.teamId);
      const body = z
        .object({
          documentType: z.enum(['college_id', 'payment_proof', 'additional_document']),
          participantId: z.string().uuid().optional(),
          idempotencyKey: z.string().trim().min(8).max(160),
        })
        .parse(req.body);

      if (!req.file) {
        res.status(400).json({ error: 'Uploaded file is required in "file" multipart field' });
        return;
      }

      const document = await uploadTeamDocument({
        teamId,
        documentType: body.documentType,
        participantId: body.participantId,
        idempotencyKey: body.idempotencyKey,
        fileBuffer: req.file.buffer,
        mimeType: req.file.mimetype,
        originalName: req.file.originalname,
      });

      res.status(201).json({ document });
    } catch (err) {
      if (
        err instanceof Error &&
        /(unsupported|binary signature|exceeds|file must be|disallowed|required|not found|empty|limit)/i.test(
          err.message
        )
      ) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  }
);

publicRouter.post('/registrations/:teamId/complete', async (req, res, next) => {
  try {
    const teamId = z.string().uuid().parse(req.params.teamId);
    const confirmation = await finalizeTeamRegistration(teamId);
    res.status(200).json(confirmation);
  } catch (err) {
    if (
      err instanceof Error &&
      /(incomplete|missing uploaded|not found)/i.test(err.message)
    ) {
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  }
});
