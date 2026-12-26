import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { renderApp } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    getSession: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

beforeEach(() => {
  vi.mocked(authClient.getSession).mockResolvedValue({ data: null, error: null } as never);
});
afterEach(() => vi.clearAllMocks());

describe('/forgot-password', () => {
  it('is linked from sign-in', async () => {
    renderApp('/sign-in');
    expect(await screen.findByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });

  it('always shows the neutral message after submitting', async () => {
    vi.mocked(authClient.requestPasswordReset).mockResolvedValue({
      data: {},
      error: null,
    } as never);
    renderApp('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'If an account exists for that email',
    );
    expect(authClient.requestPasswordReset).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'asha@example.com' }),
    );
  });

  it('shows an error when the request itself fails', async () => {
    vi.mocked(authClient.requestPasswordReset).mockResolvedValue({
      data: null,
      error: { message: 'Too many attempts', status: 429 },
    } as never);
    renderApp('/forgot-password');
    await userEvent.type(await screen.findByLabelText('Email'), 'asha@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
  });
});

describe('/reset-password', () => {
  it('explains a missing token and offers a new link', async () => {
    renderApp('/reset-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('missing, expired or already used');
    expect(screen.getByRole('link', { name: 'Request a new link' })).toBeInTheDocument();
  });

  it('rejects mismatched passwords without calling the API', async () => {
    renderApp('/reset-password?token=abc');
    await userEvent.type(await screen.findByLabelText('New password'), 'new-password-1');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'different-pass-2');
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    expect(authClient.resetPassword).not.toHaveBeenCalled();
  });

  it('resets, then lands on sign-in', async () => {
    vi.mocked(authClient.resetPassword).mockResolvedValue({ data: {}, error: null } as never);
    const { router } = renderApp('/reset-password?token=abc');
    await userEvent.type(await screen.findByLabelText('New password'), 'new-password-1');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(authClient.resetPassword).toHaveBeenCalledWith({
      newPassword: 'new-password-1',
      token: 'abc',
    });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'));
  });

  it('shows the invalid-link state when the token is rejected', async () => {
    vi.mocked(authClient.resetPassword).mockResolvedValue({
      data: null,
      error: { message: 'Invalid token', status: 400 },
    } as never);
    renderApp('/reset-password?token=old');
    await userEvent.type(await screen.findByLabelText('New password'), 'new-password-1');
    await userEvent.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
    await userEvent.click(screen.getByRole('button', { name: 'Save new password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('missing, expired or already used');
  });
});
