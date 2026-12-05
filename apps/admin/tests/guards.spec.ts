/**
 * P1-AD-08: the guards and sign-out against the real API. No panel page opens without a full session;
 * a signed-out visit returns to the page after sign-in; an admin without two-factor only reaches the setup
 * wizard; sign-out ends the session and the Back button cannot show panel data again.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  createTestAdmin,
  resetSignInLimits,
  signInThroughApi,
  upcomingTotpCode,
  type TestAdmin,
} from './support/admin-accounts';

async function signInWithForm(page: Page, admin: TestAdmin): Promise<void> {
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('a signed-out visit goes to sign-in and comes back to the page after it', async ({ page }) => {
  const admin = await createTestAdmin();
  await page.goto('/system/admin-users?page=2');
  await expect(page).toHaveURL('/login?next=%2Fsystem%2Fadmin-users%3Fpage%3D2');
  await signInWithForm(page, admin);
  await page
    .getByLabel('Six-digit code')
    .pressSequentially(upcomingTotpCode(admin.totpSecret ?? ''));
  await expect(page).toHaveURL('/system/admin-users?page=2');
});

test('the dashboard shows the signed-in admin', async ({ page, context }) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: `Welcome, ${admin.displayName}` })).toBeVisible();
});

test('a session cookie the API does not know is sent to sign-in', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: 'zappyo_admin', value: 'x'.repeat(43), url: baseURL ?? '', httpOnly: true },
  ]);
  await page.goto('/');
  await expect(page).toHaveURL('/login');
});

test('a session waiting for the two-factor code is sent back to that step', async ({ page }) => {
  const admin = await createTestAdmin();
  await page.goto('/login');
  await signInWithForm(page, admin);
  await expect(page).toHaveURL('/login/two-factor');
  await page.goto('/');
  await expect(page).toHaveURL('/login/two-factor');
  await page.goto('/two-factor/setup');
  await expect(page).toHaveURL('/login/two-factor');
});

test('an admin without two-factor only reaches the setup wizard', async ({ page }) => {
  const admin = await createTestAdmin({ enrolTwoFactor: false });
  await page.goto('/login');
  await signInWithForm(page, admin);
  await expect(page).toHaveURL('/two-factor/setup');
  // The panel pages that exist so far. (A URL with no page is the plain 404 screen, with no panel data.)
  for (const path of ['/', '/?view=games']) {
    await page.goto(path);
    await expect(page).toHaveURL(
      path === '/' ? '/two-factor/setup' : `/two-factor/setup?next=${encodeURIComponent(path)}`,
    );
    await expect(page.getByRole('heading', { name: 'Set up two-factor' })).toBeVisible();
  }
});

test('an admin who already has two-factor is sent on from the setup wizard', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  await page.goto('/two-factor/setup?next=%2Faccount');
  await expect(page).toHaveURL('/account');
});

test('sign-out ends the session and Back does not show panel data again', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  // Two panel entries in the history: sign-out replaces the second, Back returns to the first.
  await page.goto('/');
  await page.goto('/?view=again');
  const welcome = page.getByRole('heading', { name: `Welcome, ${admin.displayName}` });
  await expect(welcome).toBeVisible();

  await page.getByRole('button', { name: /^Account menu for / }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/login');
  expect((await context.cookies()).filter((cookie) => cookie.name === 'zappyo_admin')).toEqual([]);

  await page.goBack();
  await expect(page).toHaveURL('/login');
  await expect(welcome).toBeHidden();
  await expect(page.getByText(admin.displayName)).toBeHidden();

  // The session is really over on the server, not just forgotten by the browser.
  const response = await page.request.get('/api/v1/admin/auth/session');
  expect(response.status()).toBe(401);
});

test('the /no-access screen keeps the panel around it and passes axe in both themes', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin({ roles: ['analytics-viewer'] });
  await signInThroughApi(context, admin);
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/no-access');
    await expect(
      page.getByRole('heading', { level: 1, name: 'You do not have access to this page' }),
    ).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Account menu for / })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
  await page.getByRole('link', { name: 'Go to the dashboard' }).click();
  await expect(page).toHaveURL('/');
});
