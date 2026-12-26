import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { setPref } from '@/lib/prefs';
import { fakeSession, renderApp, setViewport } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: { getSession: vi.fn(), signOut: vi.fn() },
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast, Toaster: () => null }));

type Patch = Record<string, unknown>;
let patches: Patch[];
let failPatch: boolean;
let me: Record<string, unknown>;

beforeEach(() => {
  setViewport(1280);
  setPref('bb-lang', 'en'); // the pref store keeps an in-memory copy across tests
  patches = [];
  failPatch = false;
  me = {
    ...fakeSession.user,
    emailVerified: false,
    phone: null,
    preferredLanguage: 'en',
    timezone: 'Asia/Kolkata',
    upiId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  vi.mocked(authClient.getSession).mockResolvedValue({ data: fakeSession, error: null } as never);
  vi.mocked(authClient.signOut).mockResolvedValue({} as never);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : undefined;
      const url = new URL(request?.url ?? String(input), 'http://localhost');
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      if (url.pathname === '/api/me' && method === 'PATCH') {
        const raw = init?.body ?? (request ? await request.text() : '{}');
        const body = JSON.parse(String(raw)) as Patch;
        if (failPatch)
          return Response.json(
            { success: false, error: 'Validation Error', message: 'upiId: nope / ଭୁଲ' },
            { status: 400 },
          );
        patches.push(body);
        me = { ...me, ...body };
        return Response.json({ success: true, data: { user: me } });
      }
      if (url.pathname === '/api/me') return Response.json({ success: true, data: { user: me } });
      return Response.json({ success: true, data: {} });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Account page', () => {
  it('saves edited profile fields, trimming and clearing blanks to null', async () => {
    const user = userEvent.setup();
    renderApp('/account');
    const upi = await screen.findByLabelText('UPI ID');
    const save = screen.getByRole('button', { name: 'Save changes' });
    expect(save).toBeDisabled();

    await user.type(upi, ' asha@okhdfc ');
    await user.type(screen.getByLabelText('Phone'), '+91 98765 43210');
    await user.selectOptions(screen.getByLabelText('Time zone'), 'Asia/Tokyo');
    await user.click(save);

    await waitFor(() =>
      expect(patches[0]).toEqual({
        name: 'Asha Mohanty',
        phone: '+91 98765 43210',
        upiId: 'asha@okhdfc',
        timezone: 'Asia/Tokyo',
      }),
    );
    expect(toast.success).toHaveBeenCalledWith('Profile saved');
  });

  it('validates the UPI ID inline and does not call the API', async () => {
    const user = userEvent.setup();
    renderApp('/account');
    await user.type(await screen.findByLabelText('UPI ID'), 'not-a-upi');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('name@bank');
    expect(screen.getByLabelText('UPI ID')).toHaveAttribute('aria-invalid', 'true');
    expect(patches).toEqual([]);
  });

  it('switches language, persisting locally and to the server', async () => {
    const user = userEvent.setup();
    renderApp('/account');
    await screen.findByLabelText('UPI ID');
    await user.click(screen.getByRole('radio', { name: 'ଓଡ଼ିଆ' }));
    await waitFor(() => expect(patches).toContainEqual({ preferredLanguage: 'or' }));
    expect(localStorage.getItem('bb-lang')).toBe('or');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('reverts the language and toasts when the server rejects it', async () => {
    const user = userEvent.setup();
    renderApp('/account');
    await screen.findByLabelText('UPI ID');
    failPatch = true;
    await user.click(screen.getByRole('radio', { name: 'ଓଡ଼ିଆ' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('upiId: nope'));
    await waitFor(() => expect(localStorage.getItem('bb-lang')).toBe('en'));
  });

  it('signs out', async () => {
    const user = userEvent.setup();
    renderApp('/account');
    await screen.findByLabelText('UPI ID');
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(authClient.signOut).toHaveBeenCalled());
  });
});
