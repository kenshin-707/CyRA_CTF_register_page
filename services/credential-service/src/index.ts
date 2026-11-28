import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { getEnv } from './config/env.js';
import { credentialsRouter } from './routes/credentials.js';
import { emailsRouter } from './routes/emails.js';

export function createApp() {
  const env = getEnv();
  const app = express();

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const standardLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const exportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'cyra-ctf-credential-service',
      eventYear: 2027,
      keyVersion: env.activeKeyVersion,
    });
  });

  app.use('/api/credentials/export-csv', exportLimiter);
  app.use('/api/credentials', standardLimiter, credentialsRouter);
  app.use('/api/emails', standardLimiter, emailsRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(400).json({
        error: 'Validation error',
        details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
      });
      return;
    }

    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[credential-service] request error:', message);
    res.status(500).json({ error: message });
  });

  return app;
}

const isMainModule =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMainModule || process.env.START_SERVER === 'true') {
  const env = getEnv();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[cyra-credential-service] listening on port ${env.port} (${env.nodeEnv})`);
  });
}
