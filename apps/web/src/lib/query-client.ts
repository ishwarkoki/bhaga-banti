import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: true,
        // Do not retry client errors (401/403/404); retry network/5xx once.
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 1,
      },
    },
  });
}

/** 404 from a route not yet ported to the Hono API: show a calm notice, not an error. */
export function isPendingRoute(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}
