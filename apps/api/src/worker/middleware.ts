import { createMiddleware } from 'hono/factory';
import type { AppEnv, Bindings } from './env.js';
import { AppError } from './errors.js';

/** Resolves the Better Auth session; sets `c.var.user` / `c.var.session` or throws 401. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const result = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
  if (!result?.user) {
    throw new AppError('Unauthorized / ଅନାଧିକୃତ', 401);
  }
  c.set('user', {
    id: result.user.id,
    email: result.user.email,
    name: result.user.name,
    image: result.user.image,
  });
  c.set('session', {
    id: result.session.id,
    token: result.session.token,
    userId: result.session.userId,
    expiresAt: result.session.expiresAt,
  });
  await next();
});

type LimiterName = 'RATE_LIMIT_GENERAL' | 'RATE_LIMIT_AUTH' | 'RATE_LIMIT_INVITE';

/**
 * Workers Rate Limiting binding middleware, keyed by client IP. No-op when the
 * binding is absent (tests, environments without the binding).
 */
export function rateLimit(binding: LimiterName) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const limiter = (c.env as Bindings)[binding];
    if (limiter) {
      const key = c.req.header('cf-connecting-ip') ?? 'anonymous';
      const { success } = await limiter.limit({ key: `${binding}:${key}` });
      if (!success) {
        throw new AppError('Too many requests, please try again later / ଅଧିକ ଅନୁରୋଧ', 429);
      }
    }
    await next();
  });
}
