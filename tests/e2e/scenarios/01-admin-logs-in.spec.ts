/**
 * Scenario 1, "Admin logs in" (kyp/testing.md section 4; P1-PL-10). An admin with two-factor on signs in
 * with the password and then a code from the authenticator app and reaches the dashboard; a wrong password
 * and a wrong code are refused on the way. An admin with two-factor off needs only the password
 * (decision 0019). An admin without the permission for a screen cannot open it, and the API refuses the
 * request behind it too.
 */
import { expect, test, type Page } from '@playwright/test';

import {
  createTestAdmin,
  resetSignInLimits,
  signInThroughApi,
  upcomingTotpCode,
  type TestAdmin,
} from '../fixtures/admin-accounts';

async function submitPassword(page: Page, admin: TestAdmin, password: string): Promise<void> {
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

async function expectDashboardFor(page: Page, admin: TestAdmin): Promise<void> {
  await expect(page).toHaveURL('/');
  await expect(
    page.getByRole('heading', { level: 1, name: `Welcome, ${admin.displayName}` }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Account menu for ${admin.displayName}` }),
  ).toBeVisible();
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('an admin with two-factor signs in with the password and a code, and reaches the dashboard', async ({
  page,
}) => {
  const admin = await createTestAdmin({ twoFactor: true });

  await page.goto('/');
  await expect(page).toHaveURL('/login');

  await submitPassword(page, admin, `${admin.password}-wrong`);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Email or password is incorrect.',
  );

  await submitPassword(page, admin, admin.password);
  await expect(page).toHaveURL('/login/two-factor');

  const code = page.getByLabel('Six-digit code');
  await code.pressSequentially('000000');
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'That code is not correct.',
  );
  await expect(page).toHaveURL('/login/two-factor');

  await code.pressSequentially(upcomingTotpCode(admin.totpSecret ?? ''));
  await expectDashboardFor(page, admin);
});

test('an admin with two-factor off signs in with the password alone', async ({ page }) => {
  const admin = await createTestAdmin();

  await page.goto('/login');
  await submitPassword(page, admin, admin.password);

  await expectDashboardFor(page, admin);
});

test('an admin without the permission cannot open a guarded screen, and the API refuses it', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin({ roles: ['content-manager'] });
  await signInThroughApi(context, admin);

  await page.goto('/system/admin-users');

  await expect(page).toHaveURL('/no-access');
  await expect(
    page.getByRole('heading', { level: 1, name: 'You do not have access to this page' }),
  ).toBeVisible();
  // The screen is not the only guard: the same session asking the API is refused. The request goes through
  // the admin origin's `/api` path, as the panel's own calls do, so the session cookie (host-only, and
  // `Secure` on the release stack) goes with it.
  const response = await page.request.get('/api/v1/admin/admin-users');
  expect(response.status()).toBe(403);
  expect(await response.json()).toMatchObject({ error: { code: 'FORBIDDEN' } });
});
