import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import app from '../../src/worker/index.js';

const BASE = env.BETTER_AUTH_URL;

function fakeLimiter(allow: boolean) {
  const keys: string[] = [];
  const limiter: RateLimit = {
    limit: async ({ key }) => {
      keys.push(key);
      return { success: allow };
    },
  };
  return { limiter, keys };
}

async function call(path: string, bindings: Record<string, unknown>, headers: HeadersInit = {}) {
  const ctx = createExecutionContext();
  const response = await app.fetch(
    new Request(`${BASE}${path}`, { headers }),
    { ...env, ...bindings },
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

describe('worker: rate limiting', () => {
  it('passes through when the binding is absent', async () => {
    const response = await call('/api/me', {});
    expect(response.status).toBe(401);
  });

  it('returns 429 with the error envelope and bilingual message when exceeded', async () => {
    const { limiter } = fakeLimiter(false);
    const response = await call('/api/me', { RATE_LIMIT_GENERAL: limiter });
    expect(response.status).toBe(429);
    const body = (await response.json()) as { success: boolean; error: string; message: string };
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/Too many requests/);
    expect(body.message).toMatch(/[\u0B00-\u0B7F]/);
  });

  it('keys anonymous requests by CF-Connecting-IP', async () => {
    const { limiter, keys } = fakeLimiter(true);
    await call('/api/me', { RATE_LIMIT_GENERAL: limiter }, { 'cf-connecting-ip': '203.0.113.7' });
    expect(keys).toEqual(['RATE_LIMIT_GENERAL:ip:203.0.113.7']);
  });

  it('applies the stricter auth limiter to /api/auth/*', async () => {
    const { limiter } = fakeLimiter(false);
    const response = await call('/api/auth/get-session', { RATE_LIMIT_AUTH: limiter });
    expect(response.status).toBe(429);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/authentication attempts/);
  });
});
