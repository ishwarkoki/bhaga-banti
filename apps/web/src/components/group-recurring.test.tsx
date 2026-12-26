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
const group = () => ({
  id: G1,
  name: 'Flat',
  description: null,
  createdBy: U1,
  isArchived: 'false',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  members: [member(U1, 'Asha', 'admin'), member(U2, 'Biswa', 'member')],
});
const template = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  groupId: G1,
  paidBy: U1,
  createdBy: U1,
  payer: user(U1, 'Asha'),
  amount: 12000,
  description: 'Rent',
  category: 'other',
  notes: null,
  splitType: 'equal',
  splits: [],
  frequency: 'monthly',
  startDate: '2026-01-31',
  endDate: null,
  nextRunDate: '2026-12-31',
  lastRunDate: null,
  paused: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

type Call = { method: string; path: string; body?: Record<string, unknown> };
let calls: Call[];
let templates: ReturnType<typeof template>[];
let me: string;
let failTemplate: boolean;

const ok = (data?: unknown, status = 200) => Response.json({ success: true, data }, { status });

beforeEach(() => {
  setViewport(1280);
  calls = [];
  templates = [template()];
  me = U1;
  failTemplate = false;
  vi.mocked(authClient.getSession).mockImplementation(
    async () =>
      ({ data: { ...fakeSession, user: { ...fakeSession.user, id: me } }, error: null }) as never,
  );
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : undefined;
      const url = new URL(request?.url ?? String(input), 'http://localhost');
      const method = (request?.method ?? init?.method ?? 'GET').toUpperCase();
      const raw = init?.body ?? (request ? await request.text() : undefined);
      const body = typeof raw === 'string' && raw ? (JSON.parse(raw) as Call['body']) : undefined;
      calls.push({ method, path: url.pathname, body });
      const path = url.pathname;
      if (path === '/api/groups' && method === 'GET')
        return ok({
          groups: [group()],
          pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      if (path === `/api/groups/${G1}`) return ok(group());
      if (path === `/api/groups/${G1}/simplify`)
        return ok({
          group: { id: G1, name: 'Flat', currency: 'INR' },
          originalBalances: [],
          simplifiedDebts: [],
          totalTransactions: 0,
        });
      if (path === `/api/groups/${G1}/recurring` && method === 'GET')
        return ok({ recurring: templates });
      if (path === `/api/groups/${G1}/recurring` && method === 'POST') {
        if (failTemplate)
          return Response.json({ success: false, message: 'Nope / ନା' }, { status: 500 });
        return ok(template({ id: 'r2' }), 201);
      }
      if (path.startsWith(`/api/groups/${G1}/recurring/`)) {
        if (path.endsWith('/pause')) templates = [template({ paused: method === 'POST' })];
        return ok(template());
      }
      if (path === `/api/expenses/group/${G1}`)
        return ok({
          expenses: [],
          pagination: { page: 1, limit: 100, total: 0, totalPages: 1 },
        });
      if (path === '/api/expenses' && method === 'POST')
        return ok({ id: 'e9', groupId: G1, splits: [], payer: user(U1, 'Asha') }, 201);
      return ok({});
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const find = (method: string, path: string) =>
  calls.filter((c) => c.method === method && c.path === path).at(-1);

vi.setConfig({ testTimeout: 20_000 });

describe('recurring list', () => {
  it('shows each template with amount, frequency, next date and payer', async () => {
    templates = [template(), template({ id: 'r2', description: 'Wifi', paused: true })];
    renderApp(`/groups/${G1}`);
    const section = await screen.findByRole('region', { name: 'Recurring' });
    expect(within(section).getByText('Rent')).toBeInTheDocument();
    expect(within(section).getAllByText('₹12,000').length).toBe(2);
    expect(within(section).getAllByText(/Monthly/).length).toBe(2);
    expect(within(section).getAllByText(/Paid by You/).length).toBe(2);
    expect(within(section).getByText('Next 31 Dec')).toBeInTheDocument();
    expect(within(section).getByText('Paused')).toBeInTheDocument();
  });

  it('shows Ended for a template with no next run', async () => {
    templates = [template({ nextRunDate: null })];
    renderApp(`/groups/${G1}`);
    expect(await screen.findByText('Ended')).toBeInTheDocument();
  });

  it('is hidden when the group has none', async () => {
    templates = [];
    renderApp(`/groups/${G1}`);
    await screen.findByText('No expenses in this group');
    expect(screen.queryByRole('region', { name: 'Recurring' })).not.toBeInTheDocument();
  });

  it('pauses, resumes and deletes through the right endpoints', async () => {
    renderApp(`/groups/${G1}`);
    const ev = userEvent.setup();
    await ev.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(find('POST', `/api/groups/${G1}/recurring/r1/pause`)).toBeDefined());

    await ev.click(await screen.findByRole('button', { name: 'Resume' }));
    await waitFor(() =>
      expect(find('DELETE', `/api/groups/${G1}/recurring/r1/pause`)).toBeDefined(),
    );

    await ev.click(await screen.findByRole('button', { name: 'Delete' }));
    await ev.click(await screen.findByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(find('DELETE', `/api/groups/${G1}/recurring/r1`)).toBeDefined());
  });

  it('hides the actions from a member who is neither creator nor admin', async () => {
    me = U2;
    renderApp(`/groups/${G1}`);
    await screen.findByText('Rent');
    expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('shows the actions to a group admin who did not create the template', async () => {
    templates = [template({ createdBy: U2, paidBy: U2, payer: user(U2, 'Biswa') })];
    renderApp(`/groups/${G1}`);
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(screen.getByText(/Paid by Biswa/)).toBeInTheDocument();
  });
});

describe('add expense with Repeat', () => {
  async function fill() {
    renderApp(`/groups/${G1}`);
    const ev = userEvent.setup();
    await ev.click((await screen.findAllByRole('button', { name: /^Add expense/ }))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add expense' });
    await waitFor(() =>
      expect(within(dialog).getByRole('checkbox', { name: 'Biswa' })).toBeInTheDocument(),
    );
    await ev.type(within(dialog).getByLabelText('Amount'), '1000');
    await ev.type(within(dialog).getByLabelText('What was it for?'), 'Rent');
    return { ev, dialog };
  }

  it('creates the expense, then the template anchored on the expense date with skipStart', async () => {
    const { ev, dialog } = await fill();
    const date = within(dialog).getByLabelText('Date') as HTMLInputElement;
    const chosen = date.value;
    await ev.click(within(dialog).getByRole('button', { name: 'Monthly' }));
    expect(within(dialog).getByText(/^Next: /)).toBeInTheDocument();
    await ev.click(within(dialog).getByRole('button', { name: /^Add expense/ }));
    await waitFor(() => expect(find('POST', `/api/groups/${G1}/recurring`)).toBeDefined());
    const order = calls
      .filter((c) => c.method === 'POST' && c.path !== '/api/auth/get-session')
      .map((c) => c.path);
    expect(order.indexOf('/api/expenses')).toBeLessThan(
      order.indexOf(`/api/groups/${G1}/recurring`),
    );
    expect(find('POST', `/api/groups/${G1}/recurring`)!.body).toMatchObject({
      amount: 1000,
      description: 'Rent',
      splitType: 'equal',
      frequency: 'monthly',
      startDate: chosen,
      skipStart: true,
    });
  });

  it('does not create a template when Repeat is off', async () => {
    const { ev, dialog } = await fill();
    await ev.click(within(dialog).getByRole('button', { name: /^Add expense/ }));
    await waitFor(() => expect(find('POST', '/api/expenses')).toBeDefined());
    expect(find('POST', `/api/groups/${G1}/recurring`)).toBeUndefined();
  });

  it('keeps the expense and says the repeat was not set up when the template fails', async () => {
    failTemplate = true;
    const { ev, dialog } = await fill();
    await ev.click(within(dialog).getByRole('button', { name: 'Weekly' }));
    await ev.click(within(dialog).getByRole('button', { name: /^Add expense/ }));
    expect(
      await screen.findByText(/Expense added, but the repeat was not set up: Nope/),
    ).toBeInTheDocument();
    expect(find('POST', '/api/expenses')).toBeDefined();
    expect(find('DELETE', '/api/expenses/e9')).toBeUndefined();
  });
});
