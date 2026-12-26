import { createMiddleware } from 'hono/factory';
import type { AppEnv } from './env.js';

/**
 * Structured JSON access log. Logs method, path (no query string), status,
 * duration, request id and user id. Never logs bodies, headers or cookies.
 * The request id (cf-ray, else a UUID) is echoed in `x-request-id`.
 */
export const requestLogger = createMiddleware<AppEnv>(async (c, next) => {
  const requestId = c.req.header('cf-ray') ?? crypto.randomUUID();
  const startedAt = Date.now();
  c.header('x-request-id', requestId);

  await next();

  const status = c.res.status;
  const userId = (c.var as Partial<AppEnv['Variables']>).user?.id;
  const line = JSON.stringify({
    level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
    msg: 'request',
    requestId,
    method: c.req.method,
    path: c.req.path,
    status,
    durationMs: Date.now() - startedAt,
    ...(userId && { userId }),
  });
  if (status >= 500) console.error(line);
  else if (status >= 400) console.warn(line);
  else console.log(line);
});
