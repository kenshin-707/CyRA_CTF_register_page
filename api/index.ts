import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../services/credential-service/src/index.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url && req.url.startsWith('/api/index')) {
    const parsed = new URL(req.url, 'http://localhost');
    const apiPath = parsed.searchParams.get('__apiPath');
    if (apiPath !== null) {
      parsed.searchParams.delete('__apiPath');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${apiPath}${qs ? `?${qs}` : ''}`;
    }
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
