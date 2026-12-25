import { createAuthClient } from 'better-auth/react';

/**
 * Better Auth client. Same origin: in production the web Worker forwards /api/* to the
 * API Worker; in dev Vite proxies /api to wrangler dev. Cookies stay first-party.
 */
export const authClient = createAuthClient({
  baseURL: typeof window === 'undefined' ? 'http://localhost' : window.location.origin,
  basePath: '/api/auth',
});

export type AuthSession = typeof authClient.$Infer.Session;
