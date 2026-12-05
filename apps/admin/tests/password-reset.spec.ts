/**
 * P1-AD-10: the whole reset loop against the real API, as in development: ask for a link, follow the link
 * from the queued email, choose a new password, and sign in with it. A used link is refused, and the
 * answer to "forgot" is the same for an email nobody has.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import {
  createTestAdmin,
  latestEmailLink,
  resetSignInLimits,
  upcomingTotpCode,
} from './support/admin-accounts';

const NEUTRAL_ANSWER =
  'If that email belongs to an admin account, a link to choose a new password is on its way. The link works for 30 minutes.';

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('an admin resets the password from the emailed link and signs in with it', async ({
  page,
}) => {
  const admin = await createTestAdmin();
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page).toHaveURL('/forgot-password');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'link' })).toHaveText(NEUTRAL_ANSWER);

  const link = new URL(await latestEmailLink('admin-password-reset', admin.email, 'resetUrl'));
  expect(link.pathname).toBe('/reset-password');
  await page.goto(`${link.pathname}${link.search}`);
  const newPassword = `New-${admin.password}`;
  await page.getByLabel('New password').fill(newPassword);
  await page.getByLabel('Type it again').fill(newPassword);
  await page.getByRole('button', { name: 'Save the password' }).click();
  await expect(page.getByText('Your password is saved.')).toBeVisible();

  // The link works once.
  await page.reload();
  await page.getByLabel('New password').fill(`${newPassword}-again`);
  await page.getByLabel('Type it again').fill(`${newPassword}-again`);
  await page.getByRole('button', { name: 'Save the password' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'This link has expired or was already used. Ask for a new one.',
  );

  await page.goto('/login');
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(newPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page
    .getByLabel('Six-digit code')
    .pressSequentially(upcomingTotpCode(admin.totpSecret ?? ''));
  await expect(page.getByRole('heading', { name: `Welcome, ${admin.displayName}` })).toBeVisible();
});

test('"forgot" answers the same for an email that has no account', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill('nobody-here@zappyo.test');
  await page.getByRole('button', { name: 'Send the link' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'link' })).toHaveText(NEUTRAL_ANSWER);
});

test('the password screens have no accessibility violations in either theme', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    for (const path of ['/forgot-password', `/reset-password?token=${'a'.repeat(43)}`]) {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      const results = await new AxeBuilder({ page }).analyze();
      expect(
        results.violations.map((violation) => `${violation.id}: ${violation.help}`),
        path,
      ).toEqual([]);
    }
  }
});
