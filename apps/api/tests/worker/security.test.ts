import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import app from '../../src/worker/index.js';

const BASE = env.BETTER_AUTH_URL;

async function call(path: string, init: RequestInit = {}) {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${BASE}${path}`, init), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

describe('worker: secure headers and CORS', () => {
  it('sets secure headers', async () => {
    const response = await call('/health');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(response.headers.get('referrer-policy')).toBeTruthy();
  });

  it('allows FRONTEND_URL with credentials', async () => {
    const response = await call('/health', { headers: { Origin: env.FRONTEND_URL } });
    expect(response.headers.get('access-control-allow-origin')).toBe(env.FRONTEND_URL);
    expect(response.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('does not allow other origins', async () => {
    const response = await call('/health', { headers: { Origin: 'https://evil.example' } });
    expect(response.headers.get('access-control-allow-origin')).not.toBe('https://evil.example');
  });

  it('answers preflight for FRONTEND_URL', async () => {
    const response = await call('/api/groups', {
      method: 'OPTIONS',
      headers: {
        Origin: env.FRONTEND_URL,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(env.FRONTEND_URL);
  });
});
