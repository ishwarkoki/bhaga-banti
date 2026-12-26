import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import app from '../../src/index.js';
import { parseSender, sendEmail } from '../../src/email.js';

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
    expect(result).toEqual({ delivered: true, provider: 'resend', id: 'email_123' });
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer re_test');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      to: ['a@example.com'],
      subject: 'Hi',
    });
  });

  const message = { to: 'a@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' };
  const binding = (send: SendEmail['send']) => ({ send }) as SendEmail;

  it('sends through the Cloudflare EMAIL binding first, with a structured sender', async () => {
    const send = vi.fn(async () => ({ messageId: 'cf_1' }));
    const fetchSpy = vi.fn<typeof fetch>();
    const result = await sendEmail(
      {
        EMAIL: binding(send),
        EMAIL_FROM: 'Bhaga-Banti <noreply@example.com>',
        RESEND_API_KEY: 're_x',
      },
      message,
      fetchSpy,
    );
    expect(result).toEqual({ delivered: true, provider: 'cloudflare', id: 'cf_1' });
    expect(send).toHaveBeenCalledWith({
      from: { name: 'Bhaga-Banti', email: 'noreply@example.com' },
      to: ['a@example.com'],
      subject: 'Hi',
      html: '<p>Hi</p>',
      text: 'Hi',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('falls back to Resend when the Cloudflare send fails', async () => {
    const send = vi.fn(async () => {
      throw Object.assign(new Error('recipient not allowed on this plan'), {
        code: 'E_RECIPIENT_PLAN_RESTRICTED',
      });
    });
    const fetchSpy = vi.fn<typeof fetch>(async () => Response.json({ id: 'email_9' }));
    const result = await sendEmail(
      { EMAIL: binding(send), EMAIL_FROM: 'noreply@example.com', RESEND_API_KEY: 're_x' },
      message,
      fetchSpy,
    );
    expect(send).toHaveBeenCalledOnce();
    expect(result).toEqual({ delivered: true, provider: 'resend', id: 'email_9' });
    expect(JSON.parse(fetchSpy.mock.calls[0]![1]?.body as string)).toMatchObject({
      from: 'noreply@example.com',
    });
  });

  it('reports the Cloudflare failure when there is no Resend fallback', async () => {
    const send = vi.fn(async () => {
      throw new Error('daily limit');
    });
    const result = await sendEmail(
      { EMAIL: binding(send), EMAIL_FROM: 'noreply@example.com' },
      message,
    );
    expect(result).toEqual({ delivered: false, provider: 'cloudflare', error: 'daily limit' });
  });

  it('skips the binding without EMAIL_FROM (Cloudflare needs a verified sender)', async () => {
    const send = vi.fn(async () => ({ messageId: 'cf_2' }));
    const result = await sendEmail({ EMAIL: binding(send) }, message);
    expect(send).not.toHaveBeenCalled();
    expect(result).toEqual({ delivered: false });
  });

  it('parses display-name senders', () => {
    expect(parseSender('Bhaga-Banti <noreply@x.in>')).toEqual({
      name: 'Bhaga-Banti',
      email: 'noreply@x.in',
    });
    expect(parseSender('"Bhaga Banti" <a@x.in>')).toEqual({ name: 'Bhaga Banti', email: 'a@x.in' });
    expect(parseSender(' noreply@x.in ')).toBe('noreply@x.in');
  });
});
