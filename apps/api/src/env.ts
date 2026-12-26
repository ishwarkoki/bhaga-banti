import type { WorkerAuth } from './auth.js';

/**
 * Bindings declared in `wrangler.jsonc` (vars, secrets from `.dev.vars` /
 * `wrangler secret put`, D1 and rate limiters). Rate limiters are optional so
 * tests and environments without them still run (middleware becomes a no-op).
 */
export type Bindings = {
  DB: D1Database;
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  FRONTEND_URL: string;
  ENVIRONMENT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Cloudflare Email Service binding (primary email sender). */
  EMAIL?: SendEmail;
  /** Resend fallback, used when the binding is missing or a send fails. */
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  RATE_LIMIT_GENERAL?: RateLimit;
  RATE_LIMIT_AUTH?: RateLimit;
  RATE_LIMIT_INVITE?: RateLimit;
};

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  image?: string | null;
};

export type AuthSession = {
  id: string;
  token: string;
  userId: string;
  expiresAt: Date;
};

export type Variables = {
  auth: WorkerAuth;
  user: AuthUser;
  session: AuthSession;
};

export type AppEnv = { Bindings: Bindings; Variables: Variables };
