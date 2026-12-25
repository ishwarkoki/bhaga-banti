import { expect, test, type Page } from '@playwright/test';

/** The API is not required: every /api call is answered here. */
async function mockApi(page: Page, opts: { signedIn: boolean; validate: object; status?: number }) {
  await page.route('**/api/auth/get-session', (route) =>
    route.fulfill({
      json: opts.signedIn
        ? {
            user: { id: 'u1', name: 'Asha', email: 'asha@example.com', image: null },
            session: { id: 's1', userId: 'u1', expiresAt: new Date(Date.now() + 36e5) },
          }
        : null,
    }),
  );
  await page.route('**/api/invites/tok', (route) =>
    route.fulfill({ status: opts.status ?? 200, json: opts.validate }),
  );
}

const valid = {
  success: true,
  data: {
    invite: { id: 'i1', token: 'tok', status: 'pending', expiresAt: '2030-01-01T00:00:00Z' },
    group: { id: 'g1', name: 'Puri trip', description: null },
    invitedBy: { id: 'u2', name: 'Ravi Das', email: 'r@example.com', image: null },
  },
};

test('signed-out invite page names the group and asks to sign in', async ({ page }) => {
  await mockApi(page, { signedIn: false, validate: valid });
  await page.goto('/invite/tok');
  await expect(page.getByRole('heading', { name: 'Puri trip' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('signed-in invite page offers to join', async ({ page }) => {
  await mockApi(page, { signedIn: true, validate: valid });
  await page.goto('/invite/tok');
  await expect(page.getByRole('button', { name: 'Join Puri trip' })).toBeVisible();
});

test('an expired invite explains what to do', async ({ page }) => {
  await mockApi(page, {
    signedIn: true,
    status: 400,
    validate: { success: false, message: 'Invite link has expired / x' },
  });
  await page.goto('/invite/tok');
  await expect(page.getByRole('heading', { name: 'This invite has expired' })).toBeVisible();
});
