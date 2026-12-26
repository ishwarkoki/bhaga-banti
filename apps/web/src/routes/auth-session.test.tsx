import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { fakeSession, renderApp } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi.fn(),
    signOut: vi.fn(),
    signIn: { email: vi.fn(), social: vi.fn() },
    signUp: { email: vi.fn() },
  },
}));

let signedIn = false;

beforeEach(() => {
  signedIn = false;
  vi.mocked(authClient.getSession).mockImplementation(
    async () => ({ data: signedIn ? fakeSession : null, error: null }) as never,
  );
  vi.mocked(authClient.signUp.email).mockImplementation(async () => {
    signedIn = true;
    return { data: { user: fakeSession.user }, error: null } as never;
  });
  vi.mocked(authClient.signIn.email).mockImplementation(async () => {
    signedIn = true;
    return { data: { user: fakeSession.user }, error: null } as never;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        success: true,
        data: { groups: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } },
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// Regression: the session was cached as `null` by the auth page's beforeLoad, only marked
// stale after auth, and the /groups guard bounced the new user back to /sign-in.
describe('auth pages land signed-in users in the app', () => {
  it('sign-up goes to /groups, not back to sign-in', async () => {
    const ev = userEvent.setup();
    const { router } = renderApp('/sign-up');
    await ev.type(await screen.findByLabelText('Your name'), 'Asha');
    await ev.type(screen.getByLabelText('Email'), 'asha@example.com');
    await ev.type(screen.getByLabelText(/^Password/), 'correct-horse-battery');
    await ev.click(screen.getByRole('button', { name: 'Create account' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups'));
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
  });

  it('sign-in goes to the redirect target', async () => {
    const ev = userEvent.setup();
    const { router } = renderApp('/sign-in?redirect=%2Fgroups');
    await ev.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await ev.type(screen.getByLabelText(/^Password/), 'correct-horse-battery');
    await ev.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/groups'));
  });
});
