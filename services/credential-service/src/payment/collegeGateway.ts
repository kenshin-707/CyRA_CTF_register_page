import type { RequestHandler } from 'express';

// Closed adapter. No body parser, persistence, session, or settlement dependencies.
// Replace only after the bank defines authentication and acknowledgement semantics.
export const collegeCallback: RequestHandler = (req, res) => {
  res.set('Cache-Control', 'no-store');
  const pending = { integration: 'pending' };
  if (req.method === 'GET' || req.method === 'HEAD') {
    res.json({ reachable: true, ...pending });
    return;
  }
  if (req.method !== 'POST') {
    res.set('Allow', 'GET, HEAD, POST').status(405).json(pending);
    return;
  }
  const limit = 64 * 1024;
  let bytes = 0;
  const reject = (status: number) => {
    if (!res.headersSent && !res.destroyed) res.status(status).json(pending);
  };
  if (Number(req.headers['content-length']) > limit) {
    reject(413);
    req.resume();
    return;
  }
  // Count and discard bytes without parsing or logging financial data.
  req.on('data', (chunk: Buffer) => {
    bytes += chunk.length;
    if (bytes > limit) reject(413);
  });
  req.once('error', () => reject(503));
  req.once('end', () => reject(503));
  if (req.readableEnded) reject(503);
};
