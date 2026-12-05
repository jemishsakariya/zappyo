/**
 * P1-AD-06: the two-factor step against the real API. A correct code from the app reaches the page named in
 * `next`; a recovery code works once and the screen says how many are left; a wrong code shows the message.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import {
  createTestAdmin,
  resetSignInLimits,
  upcomingTotpCode,
  type TestAdmin,
} from './support/admin-accounts';

/** Signs in with the password and waits for the two-factor step. */
async function passPasswordStep(page: Page, admin: TestAdmin, next?: string): Promise<void> {
  await page.goto(next === undefined ? '/login' : `/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(admin.email);
  await page.getByLabel('Password').fill(admin.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Two-factor check' })).toBeVisible();
}

function secretOf(admin: TestAdmin): string {
  if (admin.totpSecret === null) {
    throw new Error('The test admin has no two-factor secret.');
  }
  return admin.totpSecret;
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('a correct code from the app goes to the page named in next', async ({ page }) => {
  const admin = await createTestAdmin({ twoFactor: true });
  await passPasswordStep(page, admin, '/account');
  // Typing the sixth digit sends the form; there is no button to press.
  await page.getByLabel('Six-digit code').pressSequentially(upcomingTotpCode(secretOf(admin)));
  await expect(page).toHaveURL('/account');
});

test('a recovery code signs in once and the screen says how many are left', async ({ page }) => {
  const admin = await createTestAdmin({ twoFactor: true });
  const [recoveryCode] = admin.recoveryCodes;
  if (recoveryCode === undefined) {
    throw new Error('The test admin has no recovery codes.');
  }
  await passPasswordStep(page, admin);
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByLabel('Recovery code').fill(recoveryCode);
  await page.getByRole('button', { name: 'Verify' }).click();
  // Inside main: the toast region is a status too.
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    `You have ${String(admin.recoveryCodes.length - 1)} recovery codes left.`,
  );
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL('/');

  // The same code a second time is refused.
  await page.context().clearCookies();
  await passPasswordStep(page, admin);
  await page.getByRole('button', { name: 'Use a recovery code' }).click();
  await page.getByLabel('Recovery code').fill(recoveryCode);
  await page.getByRole('button', { name: 'Verify' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'That code is not correct. Check the time on your phone and try again.',
  );
});

test('a wrong code shows the message and keeps the admin on the step', async ({ page }) => {
  const admin = await createTestAdmin({ twoFactor: true });
  await passPasswordStep(page, admin);
  const field = page.getByLabel('Six-digit code');
  await field.pressSequentially('000000');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'That code is not correct. Check the time on your phone and try again.',
  );
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();
  await expect(page).toHaveURL('/login/two-factor');
});

test('the two-factor step has no accessibility violations in either theme', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/login/two-factor');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
