import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { fakeSession, renderApp } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: { getSession: vi.fn(), signOut: vi.fn() },
}));

const preview = {
  invite: { id: 'i1', token: 'tok', status: 'pending', expiresAt: '2030-01-01T00:00:00Z' },
  group: { id: 'g1', name: 'Puri trip', description: null },
  invitedBy: { id: 'u2', name: 'Ravi Das', email: 'ravi@example.com', image: null },
};

type Reply = { status: number; body: unknown };

/** Route fetch by method + path: validate (GET) and accept (POST) are stubbed separately. */
function stubApi({ validate, accept }: { validate: Reply; accept?: Reply }) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const reply = init?.method === 'POST' && url.endsWith('/accept') ? accept : validate;
      return Response.json(reply?.body ?? { success: true, data: {} }, {
        status: reply?.status ?? 200,
      });
    }),
  );
}

const ok = (data: unknown): Reply => ({ status: 200, body: { success: true, data } });
const fail = (status: number, message: string): Reply => ({
  status,
  body: { success: false, message },
});

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: fakeSession, error: null } as never);
});
afterEach(() => vi.unstubAllGlobals());

describe('/invite/:token states', () => {
  it('valid: names the group and offers to join', async () => {
    stubApi({ validate: ok(preview) });
    renderApp('/invite/tok');
    expect(await screen.findByRole('button', { name: 'Join Puri trip' })).toBeInTheDocument();
    expect(screen.getByText(/Ravi Das invited you/)).toBeInTheDocument();
  });

  it('signed out: asks to sign in or create an account, keeping the return path', async () => {
    vi.mocked(authClient.getSession).mockResolvedValue({ data: null, error: null } as never);
    stubApi({ validate: ok(preview) });
    renderApp('/invite/tok');
    const signIn = await screen.findByRole('link', { name: 'Sign in' });
    expect(signIn).toHaveAttribute('href', expect.stringContaining('redirect=%2Finvite%2Ftok'));
    expect(screen.queryByRole('button', { name: /Join/ })).not.toBeInTheDocument();
  });

  it.each([
    ['Invite link has expired / x', 'This invite has expired'],
    ['Invite has been revoked / x', 'This invite was cancelled'],
    ['Invite already used / x', 'This invite was already used'],
  ])('%s shows a dedicated screen', async (message, title) => {
    stubApi({ validate: fail(400, message) });
    renderApp('/invite/tok');
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Join/ })).not.toBeInTheDocument();
  });

  it('unknown token: generic invalid screen', async () => {
    stubApi({ validate: fail(404, 'Invalid invite link / x') });
    renderApp('/invite/tok');
    expect(
      await screen.findByRole('heading', { name: 'This invite link does not work' }),
    ).toBeInTheDocument();
  });

  it('already a member: accept fails with a link to the group', async () => {
    stubApi({
      validate: ok(preview),
      accept: fail(400, 'User is already a member / x'),
    });
    renderApp('/invite/tok');
    await userEvent.click(await screen.findByRole('button', { name: 'Join Puri trip' }));
    expect(
      await screen.findByRole('heading', { name: 'You are already in this group' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open group' })).toHaveAttribute('href', '/groups/g1');
  });
});
