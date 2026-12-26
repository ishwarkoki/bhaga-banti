import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettleUp } from './settle-up';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const person = (id: string, name: string, upiId: string | null = null) => ({
  id,
  userId: id,
  name,
  email: `${id}@example.com`,
  image: null,
  upiId,
});

const simplify = {
  group: { id: 'g1', name: 'Puri trip', currency: 'INR' },
  originalBalances: [],
  totalTransactions: 2,
  simplifiedDebts: [
    { from: person('me', 'Asha'), to: person('ravi', 'Ravi Das', 'ravi@okhdfc'), amount: 460 },
    { from: person('kiran', 'Kiran'), to: person('me', 'Asha'), amount: 120.5 },
  ],
};

function stubApi(posts: unknown[] = []) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        posts.push(JSON.parse(String(init.body)));
        return Response.json({ success: true, data: {} }, { status: 201 });
      }
      if (url.includes('/simplify')) return Response.json({ success: true, data: simplify });
      return Response.json({
        success: true,
        data: { settlements: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } },
      });
    }),
  );
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SettleUp groupId="g1" meId="me" />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('SettleUp', () => {
  it('shows a UPI deep link for what I owe and a waiting note for what I am owed', async () => {
    stubApi();
    setup();
    const pay = await screen.findByRole('link', { name: 'Pay with UPI' });
    expect(pay).toHaveAttribute(
      'href',
      'upi://pay?pa=ravi%40okhdfc&pn=Ravi%20Das&am=460.00&cu=INR',
    );
    expect(screen.getByText('Waiting for Kiran to pay')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Record payment' })).toHaveLength(1);
  });

  it('validates the amount and posts a rupee-number settlement', async () => {
    const posts: unknown[] = [];
    stubApi(posts);
    setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Record payment' }));

    const amount = await screen.findByLabelText('Amount');
    await userEvent.clear(amount);
    await userEvent.type(amount, '999');
    await userEvent.click(screen.getByRole('button', { name: 'Record payment', hidden: false }));
    expect(await screen.findByRole('alert')).toHaveTextContent('more than the ₹460 you owe');
    expect(posts).toHaveLength(0);

    await userEvent.clear(amount);
    await userEvent.type(amount, '200.50');
    await userEvent.click(screen.getAllByRole('button', { name: 'Record payment' }).at(-1)!);
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({ groupId: 'g1', toUserId: 'ravi', amount: 200.5, method: 'upi' });
  });
});
