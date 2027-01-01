import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestHandler } from 'express';

const context = new AsyncLocalStorage<{ id: string; start: number }>();
export const traceId = () => context.getStore()?.id;

export function timing(operation: string, start: number, status = 200, bytes = 0) {
  const trace = context.getStore();
  if (!trace) return;
  const end = performance.now();
  console.info(JSON.stringify({
    trace: trace.id, operation, offset: start - trace.start, ms: end - start, status, bytes,
  }));
}

export async function timed<T>(operation: string, task: () => Promise<T>): Promise<T> {
  if (!traceId()) return task();
  const start = performance.now();
  try {
    const result = await task();
    timing(operation, start);
    return result;
  } catch (error) {
    timing(operation, start, 500);
    throw error;
  }
}

export const registrationTiming: RequestHandler = (req, res, next) => {
  const id = req.header('x-registration-trace');
  if (process.env.REGISTRATION_DIAGNOSTICS !== '1' || !id ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ||
      !/^\/api\/public\/(check-availability|registrations\/)/.test(req.path)) return next();
  const start = performance.now();
  context.run({ id, start }, () => {
    timing('arrival', start, 0, Number(req.header('content-length')) || 0);
    const done = context.getStore()!;
    res.once('close', () => context.run(done, () =>
      timing('response', start, res.writableFinished ? res.statusCode : 499)));
    next();
  });
};

export function traceMiddleware(name: string, handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    if (!traceId()) return handler(req, res, next);
    const start = performance.now();
    handler(req, res, error => {
      timing(name, start, error ? 400 : 200);
      next(error);
    });
  };
}

// Only static resource names are recorded. Query strings and request bodies stay private.
export const databaseFetch: typeof fetch = async (input, options) => {
  if (!traceId()) return fetch(input, options);
  const url = new URL(input instanceof Request ? input.url : String(input));
  const resource = url.pathname.split('/').pop() || '';
  const name = 'db.' + (/^[a-z_]+$/.test(resource) ? resource : 'other') + '.' + (options?.method ?? 'GET');
  const start = performance.now();
  try {
    const response = await fetch(input, options);
    timing(name, start, response.status);
    return response;
  } catch (error) {
    timing(name, start, 0);
    throw error;
  }
};
