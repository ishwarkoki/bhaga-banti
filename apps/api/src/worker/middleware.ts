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

// Same wording as the Express limiters (src/middleware/rate-limit.ts).
const LIMIT_MESSAGES: Record<LimiterName, { error: string; message: string }> = {
  RATE_LIMIT_GENERAL: {
    error: 'Too many requests, please try again later',
    message: 'ଅନେକ ଅନୁରୋଧ, ଦୟାକରି ପରେ ପୁନଃଚେଷ୍ଟା କରନ୍ତୁ',
  },
  RATE_LIMIT_AUTH: {
    error: 'Too many authentication attempts, please try again later',
    message: 'ଅନେକ ପ୍ରାମାଣିକରଣ ଚେଷ୍ଟା, ଦୟାକରି ପରେ ପୁନଃଚେଷ୍ଟା କରନ୍ତୁ',
  },
  RATE_LIMIT_INVITE: {
    error: 'Too many invite requests, please try again later',
    message: 'ଅନେକ ଆମନ୍ତ୍ରଣ ଅନୁରୋଧ, ଦୟାକରି ପରେ ପୁନଃଚେଷ୍ଟା କରନ୍ତୁ',
  },
};

/**
 * Workers Rate Limiting binding middleware. Keyed by user id when a session
 * resolves, else by CF-Connecting-IP. No-op when the binding is absent (tests,
 * local dev). Auth endpoints skip the session lookup and always key by IP.
 */
export function rateLimit(binding: LimiterName) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const limiter = (c.env as Bindings)[binding];
    if (limiter) {
      let identity = `ip:${c.req.header('cf-connecting-ip') ?? 'anonymous'}`;
      if (
        binding !== 'RATE_LIMIT_AUTH' &&
        (c.req.header('cookie') || c.req.header('authorization'))
      ) {
        try {
          const result = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
          if (result?.user) identity = `user:${result.user.id}`;
        } catch {
          // fall back to IP keying
        }
      }
      const { success } = await limiter.limit({ key: `${binding}:${identity}` });
      if (!success) {
        return c.json({ success: false as const, ...LIMIT_MESSAGES[binding] }, 429, {
          'Retry-After': '60',
        });
      }
    }
    await next();
  });
}
