import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from './env.js';

/** Standard security headers (nosniff, frame options, referrer policy, HSTS...). */
export const securityHeaders = secureHeaders();

/**
 * CORS limited to FRONTEND_URL, with credentials. The web Worker proxies
 * same-origin, so this only matters for local dev against another origin.
 */
export const corsPolicy = createMiddleware<AppEnv>((c, next) =>
  cors({
    origin: c.env.FRONTEND_URL,
    credentials: true,
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
    exposeHeaders: ['x-request-id', 'content-disposition'],
    maxAge: 600,
  })(c, next),
);
