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
import {
  isAppsScriptConfigured,
  isEmailAppsScriptConfigured,
} from './services/googleAppsScriptService.js';

export function createApp() {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Queue-Secret'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const standardLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 90,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const exportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const healthHandler = (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'cyra-ctf-backend',
      database: 'supabase',
      storage: isAppsScriptConfigured() ? 'google_apps_script_drive' : 'unconfigured',
      emailTransport: isEmailAppsScriptConfigured() ? 'google_apps_script_mail' : 'resend',
      keyVersion: env.activeKeyVersion,
      emailDailyLimit: env.emailDailyLimit,
      timestamp: new Date().toISOString(),
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  app.use('/api/public', standardLimiter, publicRouter);
  app.use('/api/admin', standardLimiter, adminRouter);
  app.use('/api/credentials/export-csv', exportLimiter);
  app.use('/api/credentials', standardLimiter, credentialsRouter);
  app.use('/api/emails', standardLimiter, emailsRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      res.status(400).json({
        error:
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Uploaded file exceeds the 2 MB size limit'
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
    console.error('[cyra-backend]', err);
    res.status(500).json({ error: message });
  });

  return app;
}

const isMainServer = !process.env.VERCEL && process.env.NODE_ENV !== 'test';

if (isMainServer) {
  const env = getEnv();
  const app = createApp();
  app.listen(env.port, '0.0.0.0', () => {
    console.log(
      `[cyra-backend] Listening on port ${env.port} (Supabase + Google Drive + Resend, emailDailyLimit=${env.emailDailyLimit})`
    );
  });
}
