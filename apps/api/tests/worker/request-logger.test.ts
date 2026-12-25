import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import app from '../../src/worker/index.js';

const BASE = env.BETTER_AUTH_URL;

async function call(path: string, headers: HeadersInit = {}) {
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${BASE}${path}`, { headers }), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

afterEach(() => vi.restoreAllMocks());

describe('worker: request logger', () => {
  it('logs one structured line and echoes a generated x-request-id', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const response = await call('/health?secret=1', { cookie: 'session=abc' });
    const id = response.headers.get('x-request-id');
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const entry = JSON.parse(log.mock.calls.at(-1)![0] as string);
    expect(entry).toMatchObject({ method: 'GET', path: '/health', status: 200, requestId: id });
    expect(typeof entry.durationMs).toBe('number');
    expect(JSON.stringify(entry)).not.toContain('session=abc');
    expect(JSON.stringify(entry)).not.toContain('secret');
  });

  it('uses cf-ray as the request id and warns on 4xx', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await call('/api/me', { 'cf-ray': 'ray123-BOM' });
    expect(response.headers.get('x-request-id')).toBe('ray123-BOM');
    const entry = JSON.parse(warn.mock.calls.at(-1)![0] as string);
    expect(entry).toMatchObject({ status: 401, requestId: 'ray123-BOM', level: 'warn' });
  });
});
