import { expect, test } from '@playwright/test';

test('landing renders without horizontal scroll', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Split shared costs. Settle up over UPI.' }),
  ).toBeVisible();
  await expect(page.getByText('Sample data')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('sign-in page is reachable from the landing page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByLabel('Password')).toBeVisible();
});

test('signed-in pages redirect to sign-in when signed out', async ({ page }) => {
  await page.goto('/groups');
  await expect(page).toHaveURL(/\/sign-in\?redirect=/);
});
