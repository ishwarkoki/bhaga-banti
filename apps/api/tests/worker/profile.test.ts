import { env } from 'cloudflare:workers';
import { createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { beforeAll, describe, expect, it } from 'vitest';
import app from '../../src/worker/index.js';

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

async function signedInCookie() {
  const email = `profile+${crypto.randomUUID()}@example.com`;
  const body = { name: 'Asha', email, password: 'correct-horse-battery' };
  await call('/api/auth/sign-up/email', { method: 'POST', body: JSON.stringify(body) });
  const signIn = await call('/api/auth/sign-in/email', {
    method: 'POST',
    body: JSON.stringify({ email, password: body.password }),
  });
  return signIn.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');
}

const patch = (cookie: string, body: unknown) =>
  call('/api/me', { method: 'PATCH', headers: { Cookie: cookie }, body: JSON.stringify(body) });

describe('worker: PATCH /api/me', () => {
  // One sign-in for the file: the auth rate limit is 10 requests a minute.
  let sharedCookie = '';
  beforeAll(async () => {
    sharedCookie = await signedInCookie();
  });

  it('updates the profile and returns the user in the envelope', async () => {
    const cookie = sharedCookie;
    const response = await patch(cookie, {
      name: '  Asha Mohanty ',
      phone: '+91 98765 43210',
      preferredLanguage: 'or',
      timezone: 'Asia/Kolkata',
      upiId: 'asha@okhdfc',
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as { success: boolean; data: { user: object } };
    expect(body.success).toBe(true);
    expect(body.data.user).toMatchObject({
      name: 'Asha Mohanty',
      phone: '+91 98765 43210',
      preferredLanguage: 'or',
      timezone: 'Asia/Kolkata',
      upiId: 'asha@okhdfc',
    });

    const me = await call('/api/me', { headers: { Cookie: cookie } });
    const meBody = (await me.json()) as { data: { user: { upiId: string } } };
    expect(meBody.data.user.upiId).toBe('asha@okhdfc');
  });

  it('partial update keeps other fields and null clears the UPI ID', async () => {
    await patch(sharedCookie, { upiId: 'asha@okhdfc', timezone: 'Asia/Tokyo' });
    const response = await patch(sharedCookie, { upiId: null });
    const { data } = (await response.json()) as {
      data: { user: { upiId: string | null; timezone: string; name: string } };
    };
    expect(data.user).toMatchObject({
      upiId: null,
      timezone: 'Asia/Tokyo',
      name: expect.any(String),
    });
  });

  it.each([
    ['bad UPI id', { upiId: 'not-a-upi' }, 'UPI ID'],
    ['unknown time zone', { timezone: 'Mars/Olympus' }, 'time zone'],
    ['bad language', { preferredLanguage: 'fr' }, 'preferredLanguage'],
    ['empty name', { name: '   ' }, 'name'],
    ['bad phone', { phone: 'abc' }, 'phone number'],
    ['empty body', {}, 'Nothing to update'],
  ])('rejects %s with a 400 validation envelope', async (_label, payload, fragment) => {
    const response = await patch(sharedCookie, payload);
    expect(response.status).toBe(400);
    const body = (await response.json()) as { success: boolean; error: string; message: string };
    expect(body).toMatchObject({ success: false, error: 'Validation Error' });
    expect(body.message).toContain(fragment);
  });

  it('unauthenticated PATCH -> 401', async () => {
    const response = await call('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'x' }),
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ success: false });
  });
});
