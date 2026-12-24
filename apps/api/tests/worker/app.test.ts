import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/worker/index.js';
import { sendEmail } from '../../src/worker/email.js';

const BASE = env.BETTER_AUTH_URL;

async function call(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  headers.set('Origin', BASE);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const ctx = createExecutionContext();
  const response = await app.fetch(new Request(`${BASE}${path}`, { ...init, headers }), env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

/** `Set-Cookie` headers -> a `Cookie` request header value. */
function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

describe('worker: health', () => {
  it('GET /health returns ok', async () => {
    const response = await call('/health');
    expect(response.status).toBe(200);
    const body = (await response.json()) as { success: boolean; data: { status: string } };
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ok');
  });
});

describe('worker: auth + D1', () => {
  it('sign-up -> sign-in -> session cookie -> GET /api/me returns the user', async () => {
    const email = `asha+${crypto.randomUUID()}@example.com`;
    const password = 'correct-horse-battery';

    const signUp = await call('/api/auth/sign-up/email', {
      method: 'POST',
      body: JSON.stringify({ name: 'Asha', email, password, phone: '+919999999999' }),
    });
    expect(signUp.status).toBe(200);
    const signUpBody = (await signUp.json()) as { user: { id: string; email: string } };
    expect(signUpBody.user.email).toBe(email);

    const signIn = await call('/api/auth/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    expect(signIn.status).toBe(200);
    const cookie = cookieHeader(signIn);
    expect(cookie).toContain('better-auth.session_token=');

    const me = await call('/api/me', { headers: { Cookie: cookie } });
    expect(me.status).toBe(200);
    const meBody = (await me.json()) as {
      success: boolean;
      data: { user: Record<string, unknown> };
    };
    expect(meBody.success).toBe(true);
    expect(meBody.data.user).toMatchObject({
      id: signUpBody.user.id,
      email,
      name: 'Asha',
      emailVerified: false,
      phone: '+919999999999',
      preferredLanguage: 'en',
      timezone: 'Asia/Kolkata',
    });
  });

  it('rejects a wrong password', async () => {
    const response = await call('/api/auth/sign-in/email', {
      method: 'POST',
      body: JSON.stringify({ email: 'nobody@example.com', password: 'wrong-password' }),
    });
    expect(response.status).toBe(401);
  });
});

describe('worker: error envelope', () => {
  it('unauthenticated GET /api/me -> 401 envelope', async () => {
    const response = await call('/api/me');
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      success: false,
      error: 'Unauthorized / ଅନାଧିକୃତ',
      message: 'Unauthorized / ଅନାଧିକୃତ',
      stack: expect.any(String), // ENVIRONMENT=development in wrangler.jsonc vars
    });
  });

  it('unknown route -> 404 envelope', async () => {
    const response = await call('/api/does-not-exist');
    expect(response.status).toBe(404);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ success: false, error: 'Not Found' });
    expect(body.message).toContain('/api/does-not-exist');
  });
});

describe('worker: email', () => {
  it('logs instead of sending when RESEND_API_KEY is unset', async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const result = await sendEmail(
      {},
      { to: 'a@example.com', subject: 'Hi', html: '<p>Hi</p>' },
      fetchSpy,
    );
    expect(result).toEqual({ delivered: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('posts to Resend when RESEND_API_KEY is set', async () => {
    const fetchSpy = vi.fn<typeof fetch>(async () => Response.json({ id: 'email_123' }));
    const result = await sendEmail(
      { RESEND_API_KEY: 're_test' },
      { to: 'a@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' },
      fetchSpy,
    );
    expect(result).toEqual({ delivered: true, id: 'email_123' });
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer re_test');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      to: ['a@example.com'],
      subject: 'Hi',
    });
  });
});
