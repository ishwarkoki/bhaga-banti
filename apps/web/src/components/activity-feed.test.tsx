import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { setPref } from '@/lib/prefs';
import { fakeSession, renderApp, setViewport } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: { getSession: vi.fn(), signOut: vi.fn() },
}));

const ME = { id: 'u1', name: 'Asha Mohanty', email: 'asha@example.com', image: null };
const FRIEND = { id: 'u2', name: 'Biswa Das', email: 'biswa@example.com', image: null };
const G1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const expense = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  type: 'expense',
  group: { id: G1, name: 'Puri trip' },
  actor: ME,
  amount: 900,
  description: 'Dinner at Dalma',
  category: 'food',
  splitType: 'equal',
  occurredAt: '2026-02-03T10:00:00.000Z',
  createdAt: '2026-02-03T10:00:00.000Z',
  ...over,
});

const payment = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  type: 'settlement',
  group: { id: G1, name: 'Puri trip' },
  actor: FRIEND,
  toUser: ME,
  amount: 300,
  method: 'upi',
  notes: null,
  occurredAt: '2026-02-02T10:00:00.000Z',
  createdAt: '2026-02-02T10:00:00.000Z',
  ...over,
});

type ActivityPage = {
  activities: Record<string, unknown>[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
};

const page = (
  activities: Record<string, unknown>[],
  pagination: Partial<ActivityPage['pagination']> = {},
): ActivityPage => ({
  activities,
  pagination: {
    page: 1,
    limit: 30,
    total: activities.length,
    totalPages: 1,
    ...pagination,
  },
});

let pages: ActivityPage[];
let calls: URL[];

beforeEach(() => {
  setViewport(1280);
  setPref('bb-lang', 'en');
  pages = [page([])];
  calls = [];
  vi.mocked(authClient.getSession).mockResolvedValue({
    data: { ...fakeSession, user: { ...fakeSession.user, ...ME } },
    error: null,
  } as never);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : undefined;
      const url = new URL(request?.url ?? String(input), 'http://localhost');
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      calls.push(url);
      if (url.pathname === '/api/activity' && method === 'GET') {
        const index = Number(url.searchParams.get('page') ?? '1') - 1;
        return Response.json({ success: true, data: pages[index] ?? page([]) });
      }
      return Response.json({ success: true, data: {} });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Activity page', () => {
  it('groups expenses and payments by day and links each row to its group', async () => {
    pages = [page([expense(), payment()])];
    renderApp('/activity');

    expect(await screen.findByText('Dinner at Dalma')).toBeInTheDocument();
    expect(screen.getByText('You paid in Puri trip')).toBeInTheDocument();
    expect(screen.getByText('₹900')).toBeInTheDocument();

    expect(screen.getByText('Biswa Das paid you')).toBeInTheDocument();
    expect(screen.getByText('Payment in Puri trip')).toBeInTheDocument();
    expect(screen.getByText('UPI')).toBeInTheDocument();
    expect(screen.getByText('₹300')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Dinner at Dalma/ })).toHaveAttribute(
      'href',
      `/groups/${G1}`,
    );
    expect(screen.getByRole('link', { name: /Biswa Das paid you/ })).toHaveAttribute(
      'href',
      `/groups/${G1}?tab=settle`,
    );
  });

  it('loads the next page and appends its items', async () => {
    pages = [
      page([expense()], { total: 2, totalPages: 2 }),
      page([payment()], { page: 2, total: 2, totalPages: 2 }),
    ];
    renderApp('/activity');

    const loadMore = await screen.findByRole('button', { name: 'Load more' });
    expect(calls.some((url) => url.pathname === '/api/activity')).toBe(true);
    await userEvent.click(loadMore);

    expect(await screen.findByText('Biswa Das paid you')).toBeInTheDocument();
    expect(screen.getByText('Dinner at Dalma')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(
      calls.some((url) => url.pathname === '/api/activity' && url.searchParams.get('page') === '2'),
    ).toBe(true);
  });

  it('shows an empty state that points to groups', async () => {
    renderApp('/activity');
    expect(await screen.findByText('No activity yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to groups' })).toHaveAttribute('href', '/groups');
  });
});
