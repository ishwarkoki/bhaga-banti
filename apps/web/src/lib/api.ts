import { hc } from 'hono/client';
import type { AppType } from '@bhaga/api';

/** Typed client for routes registered in the Hono API Worker (`AppType`). */
export const api = hc<AppType>(typeof window === 'undefined' ? 'http://localhost' : '/', {
  init: { credentials: 'include' },
});

/** Error thrown for non-2xx API responses, carrying the server's message. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Envelope<T> = { success: boolean; data?: T; message?: string; error?: string };

/** Unwraps the `{ success, data, message }` envelope or throws `ApiError`. */
export async function unwrap<T>(response: Response): Promise<T> {
  let body: Envelope<T> | undefined;
  try {
    body = (await response.json()) as Envelope<T>;
  } catch {
    body = undefined;
  }
  if (!response.ok || !body?.success) {
    throw new ApiError(
      body?.message ?? body?.error ?? `Request failed (${response.status})`,
      response.status,
    );
  }
  return body.data as T;
}

/**
 * Fetch for endpoints that exist in the API contract but are not yet registered in the
 * Hono app (being ported from Express). Once a route lands in `AppType`, switch its hook
 * to `api.…` so the types come from the server.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  return unwrap<T>(response);
}

/** First line of an API message (server messages are "English / Odia"). */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message.split(' / ')[0] ?? error.message;
  return 'Something went wrong. Try again.';
}
