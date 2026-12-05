import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../services/credential-service/src/index.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

let cachedApp: ReturnType<typeof createApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.url && req.url.startsWith('/api/index')) {
      const parsed = new URL(req.url, 'http://localhost');
      const apiPath = parsed.searchParams.get('__apiPath');
      if (apiPath !== null) {
        parsed.searchParams.delete('__apiPath');
        const qs = parsed.searchParams.toString();
        req.url = `/api/${apiPath}${qs ? `?${qs}` : ''}`;
      }
    }

    const app = getApp();
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Backend initialization failed';
    console.error('[cyra-vercel-api]', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: message }));
    }
  }
}
