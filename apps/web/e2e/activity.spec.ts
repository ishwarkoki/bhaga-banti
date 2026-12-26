import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Activity: the signed-in navigation opens a shared timeline of expenses and payments,
 * grouped by day, with links back to each group and Load more across pages.
 */
const ME = { id: 'u1', name: 'Asha Mohanty', email: 'asha@example.com', image: null };
const FRIEND = { id: 'u2', name: 'Biswa Das', email: 'biswa@example.com', image: null };
const GROUP_ID = '8d1c2f4a-5b6e-4f70-9a81-0b2c3d4e5f60';

const json = (route: Route, data: unknown, status = 200) =>
  route.fulfill({ status, json: { success: true, data } });

const pages = {
  1: {
    activities: [
      {
        id: 'e1',
        type: 'expense',
        group: { id: GROUP_ID, name: 'Puri trip' },
        actor: ME,
        amount: 900,
        description: 'Dinner at Dalma',
        category: 'food',
        splitType: 'equal',
        occurredAt: '2026-02-03T10:00:00.000Z',
        createdAt: '2026-02-03T10:00:00.000Z',
      },
      {
        id: 's1',
        type: 'settlement',
        group: { id: GROUP_ID, name: 'Puri trip' },
        actor: FRIEND,
        toUser: ME,
        amount: 300,
        method: 'upi',
        notes: null,
        occurredAt: '2026-02-02T10:00:00.000Z',
        createdAt: '2026-02-02T10:00:00.000Z',
      },
    ],
    pagination: { page: 1, limit: 30, total: 3, totalPages: 2 },
  },
  2: {
    activities: [
      {
        id: 'e2',
        type: 'expense',
        group: { id: GROUP_ID, name: 'Puri trip' },
        actor: FRIEND,
        amount: 120,
        description: 'Auto fare',
        category: 'transportation',
        splitType: 'equal',
        occurredAt: '2026-02-01T10:00:00.000Z',
        createdAt: '2026-02-01T10:00:00.000Z',
      },
    ],
    pagination: { page: 2, limit: 30, total: 3, totalPages: 2 },
  },
} as const;

async function mockApi(page: Page) {
  await page.route('**/api/auth/get-session', (route) =>
    route.fulfill({
      json: {
        user: { ...ME, emailVerified: true },
        session: { id: 's1', userId: ME.id, expiresAt: '2030-01-01T00:00:00.000Z', token: 't' },
      },
    }),
  );
  await page.route('**/api/**', (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.startsWith('/api/auth/')) return route.fallback();
    if (pathname === '/api/activity') {
      const pageNumber = Number(searchParams.get('page') ?? '1');
      return json(route, pages[pageNumber as keyof typeof pages] ?? pages[1]);
    }
    if (pathname === '/api/groups') {
      return json(route, {
        groups: [],
        pagination: { page: 1, limit: 100, total: 0, totalPages: 0 },
      });
    }
    return json(route, {});
  });
}

test('signed-in navigation opens the activity timeline with load more', async ({ page }) => {
  await mockApi(page);
  await page.goto('/groups');
  await expect(page.getByRole('heading', { level: 1, name: 'Groups' })).toBeVisible();

  await page.getByRole('link', { name: 'Activity' }).click();
  await expect(page).toHaveURL(/\/activity$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Activity' })).toBeVisible();

  const dinner = page.getByRole('link', { name: /Dinner at Dalma/ });
  await expect(dinner).toContainText('You paid in Puri trip');
  await expect(dinner).toContainText('₹900');
  await expect(dinner).toHaveAttribute('href', `/groups/${GROUP_ID}`);

  const payment = page.getByRole('link', { name: /Biswa Das paid you/ });
  await expect(payment).toContainText('Payment in Puri trip');
  await expect(payment).toContainText('UPI');
  await expect(payment).toContainText('₹300');
  await expect(payment).toHaveAttribute('href', `/groups/${GROUP_ID}?tab=settle`);

  await page.getByRole('button', { name: 'Load more' }).click();
  const auto = page.getByRole('link', { name: /Auto fare/ });
  await expect(auto).toContainText('Biswa Das paid in Puri trip');
  await expect(auto).toContainText('₹120');
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
