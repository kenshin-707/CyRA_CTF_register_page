import { isRealPaymentEnabled } from './payment/gateway.js';
import { collegeCallback } from './payment/collegeGateway.js';
import { authRouter, AuthFailure } from './security/auth.js';
import { freshSchema } from './config/schema.js';
import { pdfDriveFromEnv } from './pdf/storage.js';
import { createCanonicalPaymentRouter, createPdfRouter } from './pdf/routes.js';
import cors from 'cors';
import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import multer from 'multer';
import { ZodError } from 'zod';
import { getEnv } from './config/env.js';
import { adminRouter } from './routes/admin.js';
import { credentialsRouter } from './routes/credentials.js';
import { emailsRouter } from './routes/emails.js';
import { publicRouter } from './routes/public.js';
export function createApp() {
  const env = getEnv();
  if (!freshSchema()) throw Error('Fresh schema required');
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  app.use(
    cors({
      origin: env.corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      exposedHeaders: ['Retry-After'],
      allowedHeaders: ['Content-Type', 'X-Pdf-Session'],
    }),
  );
  const pdfStore = pdfDriveFromEnv(process.env);
  app.all('/register/payment/callback', collegeCallback);
  app.use(express.json({ limit: '1mb' }));

  const standardLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 90,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use(
    '/register/payment',
    standardLimiter,
    createCanonicalPaymentRouter(pdfStore, []),
  );

  const exportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const healthHandler = (_req: Request, res: Response) => {
    if (freshSchema()) {
      res.json({
        ok: true,
        service: 'cyra-ctf-backend',
        database: 'supabase',
        mode: 'fresh',
        storage: 'pdf-drive-configured',
        payment: isRealPaymentEnabled() ? 'configured' : 'unavailable',
        keyVersion: env.activeKeyVersion,
      });
      return;
    }
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  if (freshSchema()) {
    // Explicitly exclude all historical write paths, even for authenticated admins.
    const paymentRoutes = isRealPaymentEnabled() ? '|pay|retry|cancel' : '';
    const enabled = new RegExp(
      `^\\/api\\/(auth\\/(login|session|refresh|logout|verify-password)|public\\/(stats|timeline|check-availability)|pdf\\/(admin|status|finish|upload${paymentRoutes})|admin\\/(users(\\/[a-f0-9-]{36}\\/active)?|teams\\/export|event-config|timeline|dashboard-summary|teams(\\/[a-f0-9-]{36})?|audit-logs)|credentials\\/(export-audit|statuses|provisioning|export-csv|reveal)|emails\\/(queue-stats|audit|switch|run|tick|retry|inspect))$`,
    );
    app.use((req, res, next) => {
      res.set('Cache-Control', 'private, no-store');
      if (!enabled.test(req.path)) {
        res.sendStatus(404);
        return;
      }
      next();
    });
    const authLimit = (max: number) =>
      rateLimit({
        windowMs: 60000,
        max,
        standardHeaders: true,
        legacyHeaders: false,
        message: { code: 'limited', error: 'Too many requests. Wait a minute and retry.' },
      });
    app.use(
      [
        '/api/auth/login',
        '/api/auth/verify-password',
        '/api/credentials/reveal',
        '/api/credentials/export-csv',
      ],
      authLimit(15),
    );
    app.use('/api/auth', authLimit(90), authRouter);
    app.use('/api/admin/teams/export', exportLimiter);
    app.use('/api/pdf', standardLimiter, createPdfRouter(pdfStore, []));
  }
  // Independent budgets keep page refreshes separate from availability and paid recovery.
  const publicLimit = (max: number) =>
    rateLimit({
      windowMs: 60000,
      max,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests. Please wait before retrying.' },
    });
  app.use(['/api/public/stats', '/api/public/timeline'], publicLimit(300));
  app.use('/api/public/check-availability', publicLimit(180));
  app.use('/api/public', publicRouter);
  app.use('/api/admin', standardLimiter, adminRouter);
  app.use('/api/credentials/export-csv', exportLimiter);
  app.use('/api/credentials', standardLimiter, credentialsRouter);
  app.use('/api/emails', standardLimiter, emailsRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AuthFailure) {
      res.status(err.status).json({ code: err.code, error: err.message });
      return;
    }
    if (err instanceof multer.MulterError) {
      res.status(400).json({
        error:
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Uploaded file exceeds the PDF size limit'
            : `Upload error: ${err.message}`,
      });
      return;
    }

    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation failed',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error';
    if (/^\/api\/(admin|auth|credentials|emails)\//.test(_req.path)) {
      res
        .status(503)
        .json({
          code: 'unavailable',
          error: 'Administrator service unavailable. Please try again shortly.',
        });
      return;
    }
    console.error('[cyra-backend] request failed');
    res
      .status(500)
      .json({
        error:
          freshSchema() || _req.originalUrl.startsWith('/api/public/')
            ? 'Unable to confirm your registration. Please check your details and try again.'
            : message,
      });
  });

  return app;
}

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test') {
  const env = getEnv();
  createApp().listen(env.port, env.nodeEnv === 'development' ? '127.0.0.1' : '0.0.0.0');
}
