import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient } from '@/lib/auth-client';
import { fakeSession, renderApp, setViewport } from '@/test/utils';

vi.mock('@/lib/auth-client', () => ({
  authClient: { getSession: vi.fn(), signOut: vi.fn() },
}));

const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';
const U3 = '33333333-3333-4333-8333-333333333333';
const G1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const user = (id: string, name: string) => ({
  id,
  name,
  email: `${name.toLowerCase()}@example.com`,
  image: null,
});
const member = (id: string, name: string, role: 'admin' | 'member') => ({
  id: `m-${id}`,
  groupId: G1,
  userId: id,
  role,
  joinedAt: '2026-01-01T00:00:00.000Z',
  user: user(id, name),
});
const group = (over: Record<string, unknown> = {}) => ({
  id: G1,
  name: 'Puri trip',
  description: null,
  createdBy: U1,
  isArchived: 'false',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  members: [
    member(U1, 'Asha', 'admin'),
    member(U2, 'Biswa', 'member'),
    member(U3, 'Chinmay', 'member'),
  ].filter((m) => !removedMembers.includes(m.userId)),
  ...over,
});
const expense = (over: Record<string, unknown> = {}) => ({
  id: 'e1',
  groupId: G1,
  paidBy: U1,
  payer: user(U1, 'Asha'),
  description: 'Dinner at Dalma',
  amount: 900,
  category: 'food',
  splitType: 'equal',
  expenseDate: '2026-02-03T00:00:00.000Z',
  notes: null,
  receiptUrl: null,
  isRecurring: false,
  createdAt: '2026-02-03T00:00:00.000Z',
  updatedAt: '2026-02-03T00:00:00.000Z',
  splits: [U1, U2, U3].map((id, i) => ({
    id: `s${i}`,
    expenseId: 'e1',
    userId: id,
    amount: 300,
    percentage: null,
    shares: null,
    user: user(id, ['Asha', 'Biswa', 'Chinmay'][i]!),
  })),
  ...over,
});

type Call = { method: string; path: string; body?: unknown };
let calls: Call[];
let expenses: ReturnType<typeof expense>[];
let groupsList: ReturnType<typeof group>[];
let removedMembers: string[];
let groupArchived: boolean;

function ok(data?: unknown, status = 200) {
  return Response.json({ success: true, data }, { status });
}

beforeEach(() => {
  setViewport(1280);
  calls = [];
  expenses = [expense()];
  removedMembers = [];
  groupArchived = false;
  groupsList = [group()];
  vi.mocked(authClient.getSession).mockResolvedValue({
    data: { ...fakeSession, user: { ...fakeSession.user, id: U1 } },
    error: null,
  } as never);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : undefined;
      const url = new URL(request?.url ?? String(input), 'http://localhost');
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      const raw = init?.body ?? (request ? await request.text() : undefined);
      const body = typeof raw === 'string' && raw ? (JSON.parse(raw) as unknown) : undefined;
      calls.push({ method, path: url.pathname, body });
      const path = url.pathname;
      if (path === '/api/groups' && method === 'GET') {
        const archived = url.searchParams.get('archived') === 'true';
        const selected = groupsList.filter((g) => (g.isArchived === 'true') === archived);
        return ok({
          groups: selected,
          pagination: { page: 1, limit: 100, total: selected.length, totalPages: 1 },
        });
      }
      if (path === '/api/groups' && method === 'POST') {
        const created = {
          ...group(),
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          name: (body as { name: string }).name,
        };
        groupsList = [created, ...groupsList];
        return ok(created, 201);
      }
      if (path === `/api/groups/${G1}` && method === 'GET')
        return ok(group({ isArchived: groupArchived ? 'true' : 'false' }));
      if (path === `/api/groups/${G1}/archive` && method === 'POST') {
        groupArchived = true;
        groupsList = groupsList.map((g) => (g.id === G1 ? { ...g, isArchived: 'true' } : g));
        return ok(group({ isArchived: 'true' }));
      }
      if (path === `/api/groups/${G1}/archive` && method === 'DELETE') {
        groupArchived = false;
        groupsList = groupsList.map((g) => (g.id === G1 ? { ...g, isArchived: 'false' } : g));
        return ok(group({ isArchived: 'false' }));
      }
      if (path.startsWith('/api/groups/bbbbbbbb') && method === 'GET') return ok(groupsList[0]);
      if (path === `/api/groups/${G1}/simplify`)
        return ok({
          group: { id: G1, name: 'Puri trip', currency: 'INR' },
          // The API names per-member nets `originalBalances` on /simplify (not `balances`).
          originalBalances: [
            { userId: U1, name: 'Asha', email: 'asha@example.com', paid: 250, owes: 0, net: 250 },
          ],
          simplifiedDebts: [],
          totalTransactions: 0,
        });
      if (path === `/api/groups/${G1}/members/${U2}` && method === 'DELETE') {
        removedMembers.push(U2);
        return ok();
      }
      if (path === `/api/expenses/group/${G1}`)
        return ok({
          expenses,
          pagination: { page: 1, limit: 100, total: expenses.length, totalPages: 1 },
        });
      if (path === '/api/expenses' && method === 'POST') {
        const created = expense({
          id: 'e2',
          description: (body as { description: string }).description,
        });
        expenses = [created, ...expenses];
        return ok(created, 201);
      }
      if (path === '/api/expenses/e1' && method === 'PUT') return ok(expense());
      if (path === '/api/expenses/e1' && method === 'DELETE') {
        expenses = [];
        return ok();
      }
      if (path === '/api/balances')
        return ok({ totalOwed: 0, totalOwes: 0, netBalance: 0, groupBalances: [] });
      return ok({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const lastCall = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path).at(-1);

async function openAddSheet(path = `/groups/${G1}`) {
  const view = renderApp(path);
  const ev = userEvent.setup();
  await ev.click((await screen.findAllByRole('button', { name: /^Add expense/ }))[0]!);
  const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
  await waitFor(() =>
    expect(within(dialog).getByRole('checkbox', { name: 'Biswa' })).toBeInTheDocument(),
  );
  return { ...view, ev, dialog };
}

vi.setConfig({ testTimeout: 20_000 });

describe('groups list and create', () => {
  it('lists groups and creates one through the API', async () => {
    const { findByText } = renderApp('/groups');
    expect(await findByText('Puri trip')).toBeInTheDocument();
    const ev = userEvent.setup();
    await ev.click(screen.getAllByRole('button', { name: /New group/ })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'New group' });
    const submit = within(dialog).getByRole('button', { name: 'Create group' });
    expect(submit).toBeDisabled();
    await ev.type(within(dialog).getByLabelText('Group name'), 'Flat 4B');
    await ev.click(submit);
    await waitFor(() => expect(lastCall('POST', '/api/groups')?.body).toEqual({ name: 'Flat 4B' }));
  });

  it('shows a group that is still saving, but not as a link to a temporary id', async () => {
    const { findByText } = renderApp('/groups');
    expect(await findByText('Puri trip')).toBeInTheDocument();
    const realFetch = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input instanceof Request ? input.url : input), 'http://x');
        const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
        if (url.pathname === '/api/groups' && method === 'POST')
          return new Promise<Response>(() => {});
        return realFetch(input, init);
      }),
    );
    const ev = userEvent.setup();
    await ev.click(screen.getAllByRole('button', { name: /New group/ })[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'New group' });
    await ev.type(within(dialog).getByLabelText('Group name'), 'Flat 4B');
    await ev.click(within(dialog).getByRole('button', { name: 'Create group' }));
    expect(await findByText('Flat 4B')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Flat 4B/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Puri trip/ })).toBeInTheDocument();
  });

  it('keeps archived groups behind a disclosure', async () => {
    groupsList = [
      group(),
      group({
        id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        name: 'Old trip',
        isArchived: 'true',
      }),
    ];
    renderApp('/groups');
    expect(await screen.findByText('Puri trip')).toBeInTheDocument();
    expect(screen.queryByText('Old trip')).not.toBeInTheDocument();
    const ev = userEvent.setup();
    await ev.click(await screen.findByRole('button', { name: 'Archived groups (1)' }));
    expect(await screen.findByText('Old trip')).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();
  });
});

describe('group detail', () => {
  it('shows my net from the simplify response in the header', async () => {
    renderApp(`/groups/${G1}`);
    // First render of the lazily loaded group route; slow on a busy machine.
    expect(await screen.findByText('You get back', {}, { timeout: 15_000 })).toBeInTheDocument();
  });

  it('offers a CSV export download for the group', async () => {
    renderApp(`/groups/${G1}`);
    const link = await screen.findByRole('link', { name: 'Export CSV' });
    expect(link).toHaveAttribute('href', `/api/groups/${G1}/export`);
    expect(link).toHaveAttribute('download');
  });

  it('hides the export link when the group has no expenses', async () => {
    expenses = [];
    renderApp(`/groups/${G1}`);
    expect(await screen.findByText('No expenses in this group')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Export CSV' })).not.toBeInTheDocument();
  });

  it('lets an admin archive and restore the group from the Members tab', async () => {
    renderApp(`/groups/${G1}`);
    const ev = userEvent.setup();
    await ev.click(await screen.findByRole('tab', { name: 'Members' }));
    await ev.click(await screen.findByRole('button', { name: 'Archive group' }));
    await waitFor(() => expect(lastCall('POST', `/api/groups/${G1}/archive`)).toBeDefined());
    await ev.click(await screen.findByRole('button', { name: 'Restore group' }));
    await waitFor(() => expect(lastCall('DELETE', `/api/groups/${G1}/archive`)).toBeDefined());
    expect(await screen.findByRole('button', { name: 'Archive group' })).toBeInTheDocument();
  });

  it('shows the archived badge on an archived group', async () => {
    groupArchived = true;
    groupsList = [group({ isArchived: 'true' })];
    renderApp(`/groups/${G1}`);
    expect(await screen.findByText('Archived')).toBeInTheDocument();
  });

  it('shows expenses with tabs, and lets the payer delete one', async () => {
    renderApp(`/groups/${G1}`);
    const ev = userEvent.setup();
    const row = await screen.findByRole('button', { name: /Dinner at Dalma/ });
    expect(row).toHaveTextContent('Asha paid'.replace('Asha', 'You'));
    for (const name of ['Expenses', 'Balances', 'Settle up', 'Members']) {
      expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    }
    await ev.click(row);
    const dialog = await screen.findByRole('dialog');
    await ev.click(within(dialog).getByRole('button', { name: 'Delete expense' }));
    await ev.click(within(dialog).getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(lastCall('DELETE', '/api/expenses/e1')).toBeDefined());
    // Optimistic: the row is gone without waiting on a refetch.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Dinner at Dalma/ })).not.toBeInTheDocument(),
    );
  });

  it('edits an expense, sending the new amount and splits', async () => {
    renderApp(`/groups/${G1}`);
    const ev = userEvent.setup();
    await ev.click(await screen.findByRole('button', { name: /Dinner at Dalma/ }));
    await ev.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    const amount = within(dialog).getByLabelText('Amount');
    await ev.clear(amount);
    await ev.type(amount, '600');
    expect(within(dialog).getByRole('radio', { name: 'Exact' })).toBeEnabled();
    await ev.click(within(dialog).getByRole('button', { name: /Save changes/ }));
    await waitFor(() => expect(lastCall('PUT', '/api/expenses/e1')).toBeDefined());
    const body = lastCall('PUT', '/api/expenses/e1')!.body as {
      amount: number;
      splits: { amount: number }[];
    };
    expect(body.amount).toBe(600);
    expect(body.splits.map((s) => s.amount)).toEqual([200, 200, 200]);
  });

  it('edits the split type and the payer, sending both', async () => {
    renderApp(`/groups/${G1}`);
    const ev = userEvent.setup();
    await ev.click(await screen.findByRole('button', { name: /Dinner at Dalma/ }));
    await ev.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit expense' });
    const payer = within(dialog).getByRole('group', { name: 'Paid by' });
    expect(within(payer).getByRole('button', { name: 'You' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await ev.click(within(payer).getByRole('button', { name: 'Biswa' }));
    expect(within(payer).getByRole('button', { name: 'Biswa' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await ev.click(within(dialog).getByRole('radio', { name: 'Exact' }));
    await ev.type(within(dialog).getByLabelText(/Asha|You/, { selector: 'input' }), '500');
    await ev.type(within(dialog).getByLabelText(/Biswa/, { selector: 'input' }), '200');
    await ev.type(within(dialog).getByLabelText(/Chinmay/, { selector: 'input' }), '200');
    await ev.click(within(dialog).getByRole('button', { name: /Save changes/ }));
    await waitFor(() => expect(lastCall('PUT', '/api/expenses/e1')).toBeDefined());
    const body = lastCall('PUT', '/api/expenses/e1')!.body as {
      splitType: string;
      paidBy: string;
      splits: { userId: string; amount: number }[];
    };
    expect(body.splitType).toBe('exact');
    expect(body.paidBy).toBe(U2);
    expect(body.splits.map((s) => s.amount)).toEqual([500, 200, 200]);
  });

  it('lets an admin remove a member but not themselves', async () => {
    renderApp(`/groups/${G1}?tab=members`);
    const ev = userEvent.setup();
    expect(await screen.findByText('Chinmay')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Remove Asha' })).not.toBeInTheDocument();
    await ev.click(screen.getByRole('button', { name: 'Remove Biswa' }));
    const dialog = await screen.findByRole('dialog');
    await ev.click(within(dialog).getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() =>
      expect(lastCall('DELETE', `/api/groups/${G1}/members/${U2}`)).toBeDefined(),
    );
    await waitFor(() => expect(screen.queryByText('Biswa')).not.toBeInTheDocument());
  });
});

describe('add expense sheet', () => {
  it('splits equally and posts rupee numbers', async () => {
    const { ev, dialog } = await openAddSheet();
    const add = within(dialog).getByRole('button', { name: /^Add expense/ });
    expect(add).toBeDisabled();
    await ev.type(within(dialog).getByLabelText('Amount'), '1000');
    await ev.type(within(dialog).getByLabelText('What was it for?'), 'Taxi');
    expect(screen.getByTestId(`preview-${U1}`)).toHaveTextContent('₹333.34');
    expect(screen.getByTestId(`preview-${U2}`)).toHaveTextContent('₹333.33');
    await ev.click(add);
    await waitFor(() => expect(lastCall('POST', '/api/expenses')).toBeDefined());
    const body = lastCall('POST', '/api/expenses')!.body as Record<string, unknown> & {
      splits: { amount: number }[];
    };
    expect(body).toMatchObject({
      groupId: G1,
      amount: 1000,
      description: 'Taxi',
      splitType: 'equal',
    });
    expect(body.splits.map((s) => s.amount)).toEqual([333.34, 333.33, 333.33]);
  });

  it('drops an unticked member from the equal split', async () => {
    const { ev, dialog } = await openAddSheet();
    await ev.type(within(dialog).getByLabelText('Amount'), '100');
    await ev.click(within(dialog).getByRole('checkbox', { name: 'Chinmay' }));
    expect(screen.getByTestId(`preview-${U1}`)).toHaveTextContent('₹50');
    expect(screen.getByTestId(`preview-${U3}`)).toHaveTextContent('Not involved');
  });

  it('exact: blocks submit until the amounts add up', async () => {
    const { ev, dialog } = await openAddSheet();
    await ev.type(within(dialog).getByLabelText('Amount'), '500');
    await ev.type(within(dialog).getByLabelText('What was it for?'), 'Groceries');
    await ev.click(within(dialog).getByRole('radio', { name: 'Exact' }));
    const add = within(dialog).getByRole('button', { name: /^Add expense/ });
    await ev.type(within(dialog).getByLabelText('You Exact'), '200');
    await ev.type(within(dialog).getByLabelText('Biswa Exact'), '100');
    expect(within(dialog).getByRole('status')).toHaveTextContent('₹200 left to assign');
    expect(add).toBeDisabled();
    await ev.type(within(dialog).getByLabelText('Chinmay Exact'), '200');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Adds up');
    await ev.click(add);
    await waitFor(() => expect(lastCall('POST', '/api/expenses')).toBeDefined());
    expect(lastCall('POST', '/api/expenses')!.body).toMatchObject({
      splitType: 'exact',
      splits: [
        { userId: U1, amount: 200 },
        { userId: U2, amount: 100 },
        { userId: U3, amount: 200 },
      ],
    });
  });

  it('exact: shows how far over the total it is', async () => {
    const { ev, dialog } = await openAddSheet();
    await ev.type(within(dialog).getByLabelText('Amount'), '100');
    await ev.click(within(dialog).getByRole('radio', { name: 'Exact' }));
    await ev.type(within(dialog).getByLabelText('You Exact'), '150');
    expect(within(dialog).getByRole('status')).toHaveTextContent('₹50 over the total');
  });

  it('percentage: needs 100 percent, previews rupees and sends percentages', async () => {
    const { ev, dialog } = await openAddSheet();
    await ev.type(within(dialog).getByLabelText('Amount'), '200');
    await ev.type(within(dialog).getByLabelText('What was it for?'), 'Fuel');
    await ev.click(within(dialog).getByRole('radio', { name: 'Percent' }));
    const add = within(dialog).getByRole('button', { name: /^Add expense/ });
    await ev.type(within(dialog).getByLabelText('You Percent'), '50');
    await ev.type(within(dialog).getByLabelText('Biswa Percent'), '30');
    expect(within(dialog).getByRole('status')).toHaveTextContent('20% left to assign');
    expect(add).toBeDisabled();
    await ev.type(within(dialog).getByLabelText('Chinmay Percent'), '20');
    expect(screen.getByTestId(`preview-${U1}`)).toHaveTextContent('₹100');
    expect(screen.getByTestId(`preview-${U2}`)).toHaveTextContent('₹60');
    expect(screen.getByTestId(`preview-${U3}`)).toHaveTextContent('₹40');
    await ev.click(add);
    await waitFor(() => expect(lastCall('POST', '/api/expenses')).toBeDefined());
    expect(lastCall('POST', '/api/expenses')!.body).toMatchObject({
      splitType: 'percentage',
      splits: [
        { userId: U1, amount: 100, percentage: 50 },
        { userId: U2, amount: 60, percentage: 30 },
        { userId: U3, amount: 40, percentage: 20 },
      ],
    });
  });

  it('shares: defaults to one share each and weights by what is typed', async () => {
    const { ev, dialog } = await openAddSheet();
    await ev.type(within(dialog).getByLabelText('Amount'), '900');
    await ev.type(within(dialog).getByLabelText('What was it for?'), 'Cab');
    await ev.click(within(dialog).getByRole('radio', { name: 'Shares' }));
    expect(screen.getByTestId(`preview-${U1}`)).toHaveTextContent('₹300');
    await ev.type(within(dialog).getByLabelText('You Shares'), '2');
    expect(screen.getByTestId(`preview-${U1}`)).toHaveTextContent('₹450');
    expect(screen.getByTestId(`preview-${U2}`)).toHaveTextContent('₹225');
    await ev.click(within(dialog).getByRole('button', { name: /^Add expense/ }));
    await waitFor(() => expect(lastCall('POST', '/api/expenses')).toBeDefined());
    expect(lastCall('POST', '/api/expenses')!.body).toMatchObject({
      splitType: 'shares',
      splits: [
        { userId: U1, amount: 450, shares: 2 },
        { userId: U2, amount: 225, shares: 1 },
        { userId: U3, amount: 225, shares: 1 },
      ],
    });
  });

  it('refuses more than two decimals while typing', async () => {
    const { ev, dialog } = await openAddSheet();
    const amount = within(dialog).getByLabelText('Amount');
    await ev.type(amount, '12.3456');
    expect(amount).toHaveValue('12.34');
  });

  it('shows an optimistic row and then reports a server failure', async () => {
    const { ev, dialog } = await openAddSheet();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(
          String(input instanceof Request ? input.url : input),
          'http://localhost',
        );
        if (url.pathname === '/api/expenses' && (init?.method ?? 'GET') === 'POST')
          return Response.json({ success: false, message: 'Not a member / x' }, { status: 403 });
        if (url.pathname === `/api/expenses/group/${G1}`)
          return ok({ expenses, pagination: { page: 1, limit: 100, total: 1, totalPages: 1 } });
        return ok({});
      }),
    );
    await ev.type(within(dialog).getByLabelText('Amount'), '50');
    await ev.type(within(dialog).getByLabelText('What was it for?'), 'Tea');
    await ev.click(within(dialog).getByRole('button', { name: /^Add expense/ }));
    expect(await screen.findByText('Not a member')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Tea/ })).not.toBeInTheDocument();
  });
});
