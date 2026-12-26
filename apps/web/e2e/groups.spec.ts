import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Happy path: sign in (mocked session), create a group, add an expense with an exact split,
 * see it in the list. The API is stubbed at the network layer so the spec runs against
 * `vite preview` alone; the same flow runs against `wrangler dev` by dropping `mockApi`.
 */
const ME = { id: 'u1', name: 'Asha Mohanty', email: 'asha@example.com', image: null };
const FRIEND = { id: 'u2', name: 'Biswa Das', email: 'biswa@example.com', image: null };
const GROUP_ID = '8d1c2f4a-5b6e-4f70-9a81-0b2c3d4e5f60';

const json = (route: Route, data: unknown, status = 200) =>
  route.fulfill({ status, json: { success: true, data } });

async function mockApi(page: Page) {
  const groups: Record<string, unknown>[] = [];
  const expenses: unknown[] = [];
  let archived = false;
  const members = [ME, FRIEND].map((user, i) => ({
    id: `m${i}`,
    groupId: GROUP_ID,
    userId: user.id,
    role: i === 0 ? 'admin' : 'member',
    joinedAt: '2026-01-01T00:00:00.000Z',
    user,
  }));
  const group = (name: string, isArchived = false) => ({
    id: GROUP_ID,
    name,
    description: null,
    createdBy: ME.id,
    isArchived: isArchived ? 'true' : 'false',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    members,
  });

  await page.route('**/api/auth/get-session', (route) =>
    route.fulfill({
      json: {
        user: { ...ME, emailVerified: true },
        session: { id: 's1', userId: ME.id, expiresAt: '2030-01-01T00:00:00.000Z', token: 't' },
      },
    }),
  );
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    const method = request.method();
    if (pathname.startsWith('/api/auth/')) return route.fallback();
    if (pathname === '/api/groups' && method === 'POST') {
      const created = group((request.postDataJSON() as { name: string }).name);
      groups.push(created);
      return json(route, created, 201);
    }
    if (pathname === '/api/groups') {
      const wanted = new URL(request.url()).searchParams.get('archived') === 'true';
      const selected = groups.filter((g) => (g.isArchived === 'true') === wanted);
      return json(route, {
        groups: selected,
        pagination: { page: 1, limit: 100, total: selected.length, totalPages: 1 },
      });
    }
    if (pathname === `/api/groups/${GROUP_ID}`) return json(route, groups[0]);
    if (pathname === `/api/groups/${GROUP_ID}/archive`) {
      archived = method === 'POST';
      if (groups[0]) groups[0] = { ...groups[0], isArchived: archived ? 'true' : 'false' };
      return json(route, groups[0] ?? group('Puri trip', archived));
    }
    if (pathname === `/api/groups/${GROUP_ID}/simplify`) {
      return json(route, {
        group: { id: GROUP_ID, name: 'Puri trip', currency: 'INR' },
        originalBalances: [],
        simplifiedDebts: [],
        totalTransactions: 0,
      });
    }
    if (pathname === `/api/expenses/group/${GROUP_ID}`) {
      return json(route, {
        expenses,
        pagination: { page: 1, limit: 100, total: expenses.length, totalPages: 1 },
      });
    }
    if (pathname === '/api/expenses' && method === 'POST') {
      const body = request.postDataJSON() as {
        description: string;
        amount: number;
        splits: { userId: string; amount: number }[];
      };
      const created = {
        id: 'e1',
        groupId: GROUP_ID,
        paidBy: ME.id,
        payer: ME,
        description: body.description,
        amount: body.amount,
        category: 'other',
        splitType: 'exact',
        expenseDate: new Date().toISOString(),
        notes: null,
        receiptUrl: null,
        isRecurring: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        splits: body.splits.map((s, i) => ({
          id: `s${i}`,
          expenseId: 'e1',
          ...s,
          percentage: null,
          shares: null,
          user: s.userId === ME.id ? ME : FRIEND,
        })),
      };
      expenses.unshift(created);
      return json(route, created, 201);
    }
    return json(route, { totalOwed: 0, totalOwes: 0, netBalance: 0, groupBalances: [] });
  });
}

test('create a group and add an exact-split expense', async ({ page }) => {
  await mockApi(page);
  await page.goto('/groups');
  await expect(page.getByRole('heading', { level: 1, name: 'Groups' })).toBeVisible();

  await page
    .getByRole('button', { name: /New group/ })
    .first()
    .click();
  await page.getByLabel('Group name').fill('Puri trip');
  await page.getByRole('button', { name: 'Create group' }).click();

  await expect(page).toHaveURL(new RegExp(`/groups/${GROUP_ID}`));
  await expect(page.getByRole('heading', { level: 1, name: 'Puri trip' })).toBeVisible();

  await page
    .getByRole('button', { name: /^Add expense/ })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await sheet.getByLabel('Amount').fill('500');
  await sheet.getByLabel('What was it for?').fill('Dinner at Dalma');
  await sheet.getByRole('radio', { name: 'Exact' }).click();
  await sheet.getByLabel('You Exact').fill('200');
  await expect(sheet.getByRole('status')).toContainText('₹300 left to assign');
  await sheet.getByLabel('Biswa Das Exact').fill('300');
  await expect(sheet.getByRole('status')).toContainText('Adds up');
  await sheet.getByRole('button', { name: /^Add expense/ }).click();

  await expect(page.getByRole('button', { name: /Dinner at Dalma/ })).toBeVisible();
  // Playwright's request routing does not intercept download navigations, so the mocked
  // CSV headers never reach the browser here; the attachment filename is covered by the
  // API HTTP tests. This checks the link kicks off a download to the export endpoint.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Export CSV' }).click(),
  ]);
  expect(download.url()).toContain(`/api/groups/${GROUP_ID}/export`);

  await page.getByRole('tab', { name: 'Members' }).click();
  await page.getByRole('button', { name: 'Archive group' }).click();
  await expect(page.getByRole('button', { name: 'Restore group' })).toBeVisible();

  await page.goto('/groups');
  const archivedToggle = page.getByRole('button', { name: 'Archived groups (1)' });
  await expect(archivedToggle).toBeVisible();
  await archivedToggle.click();
  await expect(page.getByRole('link', { name: /Puri trip/ })).toBeVisible();
  await expect(page.getByText('Archived', { exact: true })).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
