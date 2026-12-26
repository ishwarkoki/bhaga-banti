import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { redirect } from '@tanstack/react-router';
import { authClient, type AuthSession } from './auth-client';

export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: async (): Promise<AuthSession | null> => {
    const { data } = await authClient.getSession();
    return data ?? null;
  },
  staleTime: 5 * 60_000,
});

/**
 * Re-reads the session after sign-in/sign-up. `invalidateQueries` is not enough: on the auth
 * pages nothing observes `['session']`, so it is only marked stale, and the next route guard's
 * `ensureQueryData` would return the cached `null` and bounce the new user back to /sign-in.
 */
export function refreshSession(queryClient: QueryClient) {
  return queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
}

/**
 * Route guard used in `beforeLoad`: resolves the Better Auth session (cached) and
 * redirects to /sign-in with a return path when there is none.
 */
export async function requireSession(queryClient: QueryClient, returnTo: string) {
  const session = await queryClient.ensureQueryData(sessionQuery);
  if (!session) {
    throw redirect({ to: '/sign-in', search: { redirect: returnTo } });
  }
  return session;
}

/** Only allow same-origin relative return paths (no open redirects). */
export function safeRedirect(target: unknown, fallback = '/groups'): string {
  return typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')
    ? target
    : fallback;
}
