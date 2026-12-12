import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getSupabaseAdmin } from '../config/supabase.js';
import {
  HOST_COLLEGE_NAME,
  isHostCollegeName,
  isValidTransactionId12,
  MAX_IMAGE_UPLOAD_BYTES,
  normalizeIndianPhoneToE164,
} from '../lib/registrationValidation.js';
import { sortAndNormalizeTimelineEvents } from '../lib/timelineConfig.js';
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

publicRouter.get('/timeline', async (_req, res, next) => {
  try {
    const supabase = getSupabaseAdmin();
    const { data: cfg, error } = await supabase
      .from('event_config')
      .select('award_venue, timeline_events, timeline_updated_at')
      .limit(1)
      .maybeSingle();

    if (error && !/timeline_events|timeline_updated_at/i.test(error.message)) {
      throw new Error(`Failed to fetch public timeline: ${error.message}`);
    }

    const row = (cfg as {
      award_venue?: string;
      timeline_events?: unknown;
      timeline_updated_at?: string | null;
    } | null) ?? null;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      events: sortAndNormalizeTimelineEvents(row?.timeline_events),
      award_venue: row?.award_venue?.trim() || 'Seminar Hall',
      updated_at: row?.timeline_updated_at ?? null,
    });
  } catch (err) {
    next(err);
  }
});

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_UPLOAD_BYTES, // 2 MB strict upload limit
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
      phone_number: z
        .string()
        .trim()
        .refine(
          (val) => {
            try {
              normalizeIndianPhoneToE164(val);
              return true;
            } catch {
              return false;
            }
          },
          { message: 'Phone number must be exactly 10 digits with +91 country code' }
        ),
      email: z.string().trim().email('Invalid email format'),
      is_leader: z.boolean(),
    });

    const body = z
      .object({
        idempotencyKey: z.string().trim().min(8).max(120),
        teamName: z.string().trim().min(2),
        teamCategory: z.enum(['internal', 'external']),
        collegeName: z.string().trim().min(3),
        transactionId: z
          .string()
          .trim()
          .refine((val) => isValidTransactionId12(val), {
            message: 'Transaction ID must be exactly 12 numeric digits',
          }),
        acceptedTermsAndPrivacy: z.literal(true, {
          errorMap: () => ({
            message: 'You must accept the Terms & Conditions and Privacy Policy before submitting',
          }),
        }),
        participants: z.array(participantSchema).min(1).max(4),
      })
      .parse(req.body);

    if (
      body.teamCategory === 'external' &&
      (isHostCollegeName(body.collegeName) ||
        body.participants.some((p) => isHostCollegeName(p.college_name)))
    ) {
      res.status(400).json({
        error: `External teams cannot register using "${HOST_COLLEGE_NAME}" as their college name.`,
      });
      return;
    }

    const result = await initTeamRegistration(body);
    res.status(result.resumed ? 200 : 201).json(result);
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({
        error: err.issues[0]?.message || 'Validation failed',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }
    if (
      err instanceof Error &&
      /(already registered|already been submitted|closed|deadline|capacity|between|leader|duplicate|missing|external teams|10 numeric digits|12 numeric digits|terms|privacy)/i.test(
        err.message
      )
    ) {
      res.status(/Registration Closed/i.test(err.message) ? 403 : 400).json({ error: err.message });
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
        /(unsupported|binary signature|exceeds|file must be|disallowed|required|not found|empty|limit|Registration Closed|closed)/i.test(
          err.message
        )
      ) {
        res.status(/Registration Closed/i.test(err.message) ? 403 : 400).json({ error: err.message });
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
      /(incomplete|missing uploaded|not found|Registration Closed|closed|rejected)/i.test(err.message)
    ) {
      res.status(/Registration Closed/i.test(err.message) ? 403 : 400).json({ error: err.message });
      return;
    }
    next(err);
  }
});
