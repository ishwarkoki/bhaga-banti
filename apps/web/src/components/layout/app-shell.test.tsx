import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { fakeSession, renderApp, setViewport } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: { getSession: vi.fn(), signOut: vi.fn() },
}));

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: fakeSession, error: null } as never);
  // No API in unit tests: every data call returns an empty group list.
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        success: true,
        data: {
          groups: [],
          pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
          totalOwed: 0,
          totalOwes: 0,
          netBalance: 0,
          groupBalances: [],
          user: { ...fakeSession.user, upiId: null, phone: null, timezone: 'Asia/Kolkata' },
        },
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('signed-in navigation by breakpoint', () => {
  it('shows the bottom tab bar (not the sidebar) on a 360px phone', async () => {
    setViewport(360);
    renderApp('/groups');
    const tabBar = await screen.findByTestId('bottom-tab-bar');
    expect(screen.queryByTestId('sidebar')).not.toBeInTheDocument();

    const nav = within(tabBar);
    expect(nav.getByRole('link', { name: 'Groups' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('button', { name: 'Add expense' })).toBeInTheDocument();
    // Activity is `planned` in the feature registry: disabled with a badge, not a dead link.
    const activity = nav.getByRole('button', { name: /Activity, Coming soon/ });
    expect(activity).toHaveAttribute('aria-disabled', 'true');
    expect(activity).not.toHaveAttribute('href');
  });

  it('shows the sidebar (not the tab bar) on a 1280px desktop', async () => {
    setViewport(1280);
    renderApp('/groups');
    const sidebar = await screen.findByTestId('sidebar');
    expect(screen.queryByTestId('bottom-tab-bar')).not.toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Roadmap' })).toHaveAttribute(
      'href',
      '/roadmap',
    );
    expect(await screen.findByText('No groups yet')).toBeInTheDocument();
  });
});

describe('auth guard', () => {
  it('redirects signed-out visitors to sign-in with a return path', async () => {
    setViewport(360);
    vi.mocked(authClient.getSession).mockResolvedValue({ data: null, error: null } as never);
    const { router } = renderApp('/groups/g1?tab=settle');

    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
    expect(router.state.location.search).toEqual({ redirect: '/groups/g1?tab=settle' });
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('lets signed-in users through to the page they asked for', async () => {
    setViewport(1280);
    const { router } = renderApp('/account');
    await waitFor(() => expect(router.state.location.pathname).toBe('/account'));
    expect(await screen.findByRole('heading', { name: 'Preferences' })).toBeInTheDocument();
  });
});
