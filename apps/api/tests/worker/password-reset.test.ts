import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import app from '../../src/index.js';

type Sent = { to: string[]; subject: string; html: string };
const sent: Sent[] = [];
// No EMAIL binding, so Resend is the sender: stubbing fetch captures what would be emailed.
const testEnv = {
  ...env,
  EMAIL: undefined,
  RESEND_API_KEY: 'test-key',
  EMAIL_FROM: 'Test <noreply@example.com>',
};

const BASE = env.BETTER_AUTH_URL;

async function post(path: string, body: unknown) {
  const ctx = createExecutionContext();
  const response = await app.fetch(
    new Request(`${BASE}${path}`, {
      method: 'POST',
      headers: { Origin: BASE, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    testEnv,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

describe('worker: password reset', () => {
  beforeEach(() => {
    sent.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        sent.push(JSON.parse(String(init?.body)) as Sent);
        return Response.json({ id: 'msg_1' });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('emails a reset link, resets the password, and the old one stops working', async () => {
    const email = `reset+${crypto.randomUUID()}@example.com`;
    const oldPassword = 'old-password-123';
    const newPassword = 'new-password-456';
    await post('/api/auth/sign-up/email', { name: 'Asha', email, password: oldPassword });

    const request = await post('/api/auth/request-password-reset', {
      email,
      redirectTo: `${BASE}/reset-password`,
    });
    expect(request.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toEqual([email]);
    expect(sent[0]!.subject).toContain('ପାସୱାର୍ଡ');

    const link = /href="([^"]+)"/.exec(sent[0]!.html)![1]!.replaceAll('&amp;', '&');
    const url = new URL(link);
    expect(url.pathname).toBe('/reset-password');
    const token = url.searchParams.get('token')!;
    expect(token).toBeTruthy();

    const reset = await post('/api/auth/reset-password', { newPassword, token });
    expect(reset.status).toBe(200);

    const oldSignIn = await post('/api/auth/sign-in/email', { email, password: oldPassword });
    expect(oldSignIn.status).toBe(401);
    const newSignIn = await post('/api/auth/sign-in/email', { email, password: newPassword });
    expect(newSignIn.status).toBe(200);

    // A used token cannot be replayed.
    const replay = await post('/api/auth/reset-password', {
      newPassword: 'another-pass-789',
      token,
    });
    expect(replay.status).toBe(400);
  });

  it('answers the same for unknown emails and sends nothing', async () => {
    const response = await post('/api/auth/request-password-reset', {
      email: `nobody+${crypto.randomUUID()}@example.com`,
      redirectTo: `${BASE}/reset-password`,
    });
    expect(response.status).toBe(200);
    expect(sent).toHaveLength(0);
  });

  it('rejects an invalid token', async () => {
    const response = await post('/api/auth/reset-password', {
      newPassword: 'whatever-123',
      token: 'bogus',
    });
    expect(response.status).toBe(400);
  });
});
