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
    const incoming = new URL(req.url || '/', 'http://localhost');
    const paymentPath = incoming.searchParams.get('__paymentPath');
    if (
      incoming.pathname === '/register/payment/callback' ||
      (incoming.pathname === '/api/index' && incoming.searchParams.has('__collegeCallback'))
    ) {
      req.url = '/register/payment/callback';
    } else if (
      incoming.pathname === '/register/payment/initiate' ||
      (incoming.pathname === '/api/index' && paymentPath === 'initiate')
    ) {
      req.url = '/register/payment/initiate';
    } else if (
      incoming.pathname === '/register/payment/status' ||
      (incoming.pathname === '/api/index' && paymentPath === 'status')
    ) {
      req.url = '/register/payment/status';
    } else if (req.url && req.url.startsWith('/api/index')) {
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
  } catch {
    const message = 'Backend initialization failed';
    console.error('[cyra-vercel-api] Backend initialization failed');
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: message }));
    }
  }
}
