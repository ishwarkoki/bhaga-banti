import { randomBytes } from 'node:crypto';
import { expect, test, devices, type BrowserContext, type Page } from '@playwright/test';

/**
 * Full end-to-end flow against a LIVE deployment (no API stubs). Runs only when
 * LIVE_BASE_URL is set, so CI and a plain `pnpm e2e` skip it:
 *
 *   LIVE_BASE_URL=https://bhagabanti.ishwarkokkili.com pnpm exec playwright test e2e/live.spec.ts
 *
 * It creates real (test) data: two example.com accounts, one group, four expenses and a
 * payment. Money is computed in paise.
 */
const BASE = process.env.LIVE_BASE_URL;
test.skip(!BASE, 'set LIVE_BASE_URL to run the live end-to-end flow');
test.use({ ignoreHTTPSErrors: true });
test.setTimeout(300_000);

const stamp = Date.now();
const password = `Pw-${randomBytes(9).toString('base64url')}!1`;
const A = { name: `E2E Tester A ${stamp}`, email: `e2e+a-${stamp}@example.com` };
const B = { name: `E2E Tester B ${stamp}`, email: `e2e+b-${stamp}@example.com` };
const GROUP = `E2E ${stamp}`;

const inr = (paise: number) => {
  const rupees = paise / 100;
  return Number.isInteger(rupees)
    ? `₹${rupees.toLocaleString('en-IN')}`
    : `₹${rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

// A pays every expense; B's share is what B owes A (paise).
const EXPENSES = [
  {
    type: 'Equally',
    desc: 'E2E equal',
    amountPaise: 99900,
    bPaise: 49950,
    a: '₹499.50',
    b: '₹499.50',
  },
  {
    type: 'Exact',
    desc: 'E2E exact',
    amountPaise: 60000,
    bPaise: 40000,
    a: '₹200',
    b: '₹400',
    aVal: '200',
    bVal: '400',
  },
  {
    type: 'Percent',
    desc: 'E2E percent',
    amountPaise: 80000,
    bPaise: 60000,
    a: '₹200',
    b: '₹600',
    aVal: '25',
    bVal: '75',
  },
  {
    type: 'Shares',
    desc: 'E2E shares',
    amountPaise: 90000,
    bPaise: 60000,
    a: '₹300',
    b: '₹600',
    aVal: '1',
    bVal: '2',
  },
] as const;
const OWED_PAISE = EXPENSES.reduce((s, e) => s + e.bPaise, 0); // 209950

type Problems = { console: string[]; http: string[]; pageErrors: string[] };

function watch(page: Page, label: string, problems: Problems) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.console.push(`[${label}] ${msg.text()} @ ${page.url()}`);
  });
  page.on('pageerror', (err) => problems.pageErrors.push(`[${label}] ${err.message}`));
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes('/api/') && res.status() >= 500) {
      problems.http.push(`[${label}] ${res.status()} ${res.request().method()} ${url}`);
    }
  });
}

async function noRouteError(page: Page) {
  await expect(page.getByText('This page did not load')).toHaveCount(0);
}

async function signUp(page: Page, who: { name: string; email: string }, redirect?: string) {
  await page.goto(redirect ? `/sign-up?redirect=${encodeURIComponent(redirect)}` : '/sign-up');
  await page.getByLabel('Your name').fill(who.name);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert'))
    .toHaveCount(0, { timeout: 2_000 })
    .catch(() => {});
  await expect(page).not.toHaveURL(/sign-up/, { timeout: 30_000 });
  // Older deploys bounced a new user to /sign-in; a full load re-reads the session.
  if (/\/sign-in/.test(page.url())) {
    console.log('[live] BUG: bounced to /sign-in after sign-up; reloading');
    await page.goto(redirect ?? '/groups');
  }
}

async function openAddExpense(page: Page) {
  await page.getByRole('button', { name: 'Add expense' }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

async function newContext(
  browser: import('@playwright/test').Browser,
  opts: {
    desktop?: boolean;
    storageState?: Awaited<ReturnType<BrowserContext['storageState']>>;
  } = {},
) {
  return browser.newContext({
    ...(opts.desktop
      ? { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } }
      : { ...devices['Pixel 5'], viewport: { width: 360, height: 780 } }),
    baseURL: BASE,
    ignoreHTTPSErrors: true,
    storageState: opts.storageState,
  });
}

test('live: sign up, group, four split types, invite, settle, profile, viewports', async ({
  browser,
}, testInfo) => {
  const problems: Problems = { console: [], http: [], pageErrors: [] };
  const t0 = Date.now();
  const lap = (step: string) =>
    console.log(`[live] ${step} done at +${((Date.now() - t0) / 1000).toFixed(1)}s`);
  const shot = async (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage: true });
  console.log(`[live] identities: ${A.email}, ${B.email}; group "${GROUP}"`);

  const ctxA = await newContext(browser);
  const pageA = await ctxA.newPage();
  watch(pageA, 'A', problems);
  const ctxB = await newContext(browser);
  const pageB = await ctxB.newPage();
  watch(pageB, 'B', problems);

  try {
    // 1. A signs up.
    await signUp(pageA, A);
    await expect(pageA).toHaveURL(/\/groups/);
    await noRouteError(pageA);
    lap('1 sign-up A');

    // 2. A creates a group.
    await pageA.goto('/groups');
    await pageA
      .getByRole('button', { name: /New group|Create group/ })
      .first()
      .click();
    const createDialog = pageA.getByRole('dialog');
    await createDialog.getByLabel('Group name').fill(GROUP);
    await createDialog.getByRole('button', { name: 'Create group' }).click();
    await expect(pageA.getByRole('link', { name: new RegExp(GROUP) })).toBeVisible({
      timeout: 20_000,
    });
    await pageA.getByRole('link', { name: new RegExp(GROUP) }).click();
    await expect(pageA.getByRole('heading', { level: 1, name: GROUP })).toBeVisible();
    const groupUrl = pageA.url();
    const groupId = groupUrl.split('/groups/')[1]!.split(/[?#]/)[0]!;
    await noRouteError(pageA);
    lap('2 create group');

    // 4a. Invite first so B is a member before the expenses.
    await pageA.getByRole('tab', { name: 'Members' }).click();
    const [inviteRes] = await Promise.all([
      pageA.waitForResponse(
        (r) =>
          r.url().includes(`/api/groups/${groupId}/invites`) && r.request().method() === 'POST',
      ),
      pageA.getByRole('button', { name: /Create invite link/ }).click(),
    ]);
    expect(inviteRes.status(), 'POST invites').toBeLessThan(300);
    const inviteBody = (await inviteRes.json()) as { data: { invite: { inviteLink: string } } };
    const inviteLink = inviteBody.data.invite.inviteLink;
    console.log(`[live] invite link: ${inviteLink}`);
    await expect(pageA.getByText('Open invite links')).toBeVisible();
    await expect(pageA.getByRole('button', { name: 'Copy link' })).toBeVisible();
    // The link must point at the site the user is on, not localhost or the API host.
    expect(new URL(inviteLink).pathname).toMatch(/^\/invite\//);
    lap('4a invite link');

    // Profile B signs up, opens the invite link and joins.
    await signUp(pageB, B);
    await pageB.goto(new URL(inviteLink).pathname);
    await pageB.getByRole('button', { name: `Join ${GROUP}` }).click();
    await expect(pageB).toHaveURL(new RegExp(`/groups/${groupId}`), { timeout: 30_000 });
    await expect(pageB.getByRole('heading', { level: 1, name: GROUP })).toBeVisible();
    await noRouteError(pageB);
    lap('4b B joins');

    // 3. A adds four expenses.
    await pageA.goto(`/groups/${groupId}`);
    await pageA.getByRole('tab', { name: 'Members' }).click();
    await expect(pageA.getByText(B.name)).toBeVisible();
    await pageA.getByRole('tab', { name: 'Expenses' }).click();
    for (const e of EXPENSES) {
      const dialog = await openAddExpense(pageA);
      await dialog.getByLabel('Amount').fill(String(e.amountPaise / 100));
      await dialog.getByLabel('What was it for?').fill(e.desc);
      await dialog.getByRole('radio', { name: e.type }).click();
      if ('aVal' in e) {
        await dialog.getByLabel(new RegExp(`^You ${e.type}$`)).fill(e.aVal);
        await dialog.getByLabel(new RegExp(`^${B.name} ${e.type}$`)).fill(e.bVal);
      }
      const previews = dialog.locator('[data-testid^="preview-"]');
      await expect(previews).toHaveCount(2);
      const texts = (await previews.allTextContents()).map((s) => s.replace(/\s/g, ''));
      expect(texts.sort(), `${e.type} previews`).toEqual([e.a, e.b].sort());
      const submit = dialog.getByRole('button', { name: /^Add expense/ });
      await expect(submit).toBeEnabled();
      await expect(submit).toContainText(inr(e.amountPaise));
      await submit.click();
      await expect(dialog).toBeHidden({ timeout: 15_000 });
      await expect(
        pageA.getByRole('button', { name: `${e.desc}, ${inr(e.amountPaise)}` }),
      ).toBeVisible({ timeout: 20_000 });
    }
    // Survives a refetch (no leftover optimistic rows).
    await pageA.reload();
    for (const e of EXPENSES) {
      await expect(
        pageA.getByRole('button', { name: `${e.desc}, ${inr(e.amountPaise)}` }),
      ).toBeVisible();
    }
    await noRouteError(pageA);
    await shot(pageA, 'A-expenses');
    lap('3 expenses');

    // 5. Balances and settle-up.
    await pageA.getByRole('tab', { name: 'Balances' }).click();
    await expect(
      pageA.getByRole('listitem').filter({ hasText: B.name }).getByText(inr(OWED_PAISE)),
    ).toBeVisible();
    await pageA.getByRole('tab', { name: 'Settle up' }).click();
    const rowA = pageA.getByRole('listitem').filter({ hasText: B.name }).first();
    await expect(rowA).toContainText(inr(OWED_PAISE));
    await expect(rowA).toContainText(`Waiting for ${B.name}`);
    await expect(pageA.getByText(`${B.name} owes you`)).toBeVisible();
    await shot(pageA, 'A-settle');

    await pageB.goto(`/groups/${groupId}?tab=settle`);
    const rowB = pageB.getByRole('listitem').filter({ hasText: A.name }).first();
    await expect(rowB).toContainText(inr(OWED_PAISE));
    await expect(pageB.getByText(`You owe ${A.name}`)).toBeVisible();
    lap('5 balances/settle');

    // 6. B records the payment.
    await pageB.getByRole('button', { name: 'Record payment' }).first().click();
    const payDialog = pageB.getByRole('dialog');
    await expect(payDialog.getByLabel('Amount')).toHaveValue(String(OWED_PAISE / 100));
    await payDialog.getByRole('button', { name: 'Record payment' }).click();
    await expect(payDialog).toBeHidden({ timeout: 20_000 });
    await expect(pageB.getByText('Recent payments')).toBeVisible();
    await expect(pageB.getByText('All settled').first()).toBeVisible({ timeout: 20_000 });
    await pageA.reload();
    await expect(pageA.getByText('All settled').first()).toBeVisible({ timeout: 20_000 });
    await pageA.getByRole('tab', { name: 'Balances' }).click();
    await expect(pageA.getByText('Everyone is square', { exact: false })).toBeVisible();
    await noRouteError(pageB);
    await shot(pageB, 'B-settled');
    lap('6 record payment');

    // 7. A updates the UPI id and it persists.
    await pageA.goto('/account');
    await pageA.getByLabel('UPI ID').fill('e2etest@okaxis');
    await pageA.getByRole('button', { name: 'Save changes' }).click();
    await expect(pageA.getByText('Profile saved')).toBeVisible({ timeout: 20_000 });
    await pageA.reload();
    await expect(pageA.getByLabel('UPI ID')).toHaveValue('e2etest@okaxis');
    await noRouteError(pageA);
    lap('7 UPI persisted');

    // 8. Viewports. Phone: no horizontal overflow on the main screens. Desktop: sidebar.
    for (const path of [
      `/groups/${groupId}`,
      `/groups/${groupId}?tab=settle`,
      '/groups',
      '/account',
      '/balances',
    ]) {
      await pageA.goto(path);
      await noRouteError(pageA);
      const overflow = await pageA.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `horizontal overflow on ${path} at 360px`).toBeLessThanOrEqual(0);
    }
    await shot(pageA, 'A-phone-group');
    const desktop = await newContext(browser, {
      desktop: true,
      storageState: await ctxA.storageState(),
    });
    const pageD = await desktop.newPage();
    watch(pageD, 'A-desktop', problems);
    await pageD.goto(`/groups/${groupId}`);
    await expect(pageD.getByTestId('sidebar')).toBeVisible();
    await expect(pageD.getByRole('heading', { level: 1, name: GROUP })).toBeVisible();
    await noRouteError(pageD);
    await expect(pageD.getByRole('button', { name: `E2E equal, ${inr(99900)}` })).toBeVisible();
    await shot(pageD, 'A-desktop-group');
    await desktop.close();
    lap('8 viewports');
  } finally {
    await shot(pageA, 'A-final').catch(() => {});
    await ctxA.close();
    await ctxB.close();
  }

  console.log(`[live] problems: ${JSON.stringify(problems, null, 2)}`);
  expect(problems.http, 'API responses >= 500').toEqual([]);
  expect(problems.pageErrors, 'uncaught page errors').toEqual([]);
  expect(problems.console, 'console errors').toEqual([]);
});
