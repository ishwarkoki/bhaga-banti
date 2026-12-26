import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import * as schema from '@bhaga/db/sqlite';
import type { Bindings } from './env.js';
import type { Database } from './db.js';

/**
 * Better Auth built per request from `c.env` (Workers have no process.env at
 * module scope). Mirrors src/config/auth.ts: same model names and additional
 * user fields; Google is enabled only when both credentials are present.
 */
export function createAuth(env: Bindings, database: Database) {
  const trustedOrigins = [env.BETTER_AUTH_URL, env.FRONTEND_URL].filter(
    (origin): origin is string => Boolean(origin),
  );

  return betterAuth({
    database: drizzleAdapter(database, { provider: 'sqlite', schema }),
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins,

    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
    },

    user: {
      modelName: 'users',
      additionalFields: {
        phone: { type: 'string', required: false },
        preferredLanguage: { type: 'string', required: false, defaultValue: 'en' },
        timezone: { type: 'string', required: false, defaultValue: 'Asia/Kolkata' },
      },
    },

    socialProviders:
      env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : undefined,

    session: {
      modelName: 'sessions',
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // Update every day
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60, // 5 minutes cache
      },
    },

    account: { modelName: 'accounts' },
    verification: { modelName: 'verifications' },
  });
}

export type WorkerAuth = ReturnType<typeof createAuth>;
