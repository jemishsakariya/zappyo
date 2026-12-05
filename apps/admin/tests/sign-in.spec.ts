/**
 * P1-AD-05 and P1-AD-22: the sign-in screen against the real API. Two-factor is optional (decision 0019):
 * the right password opens the panel for an admin without it, and moves on to the code step for one with
 * it, carrying the page to return to; a wrong one shows the message.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, resetSignInLimits } from './support/admin-accounts';

async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('the right password moves to the two-factor step and keeps the page to return to', async ({
  page,
}) => {
  const admin = await createTestAdmin({ twoFactor: true });
  await page.goto('/login?next=%2Fsystem%2Fadmin-users');
  await signIn(page, admin.email, admin.password);
  await expect(page).toHaveURL('/login/two-factor?next=%2Fsystem%2Fadmin-users');
});

test('an admin without two-factor signs in with the password alone and lands on the page asked for', async ({
  page,
}) => {
  const admin = await createTestAdmin();
  await page.goto('/login?next=%2Fsystem%2Fadmin-users');
  await signIn(page, admin.email, admin.password);
  await expect(page).toHaveURL('/system/admin-users');
});

test('an admin without two-factor and no page to return to lands on the dashboard', async ({
  page,
}) => {
  const admin = await createTestAdmin();
  await page.goto('/login');
  await signIn(page, admin.email, admin.password);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: `Welcome, ${admin.displayName}` })).toBeVisible();
});

test('a wrong password shows the message and stays on the sign-in screen', async ({ page }) => {
  const admin = await createTestAdmin();
  await page.goto('/login');
  await signIn(page, admin.email, 'not-the-password');
  // Inside main: Next.js has its own (empty) alert region for route announcements.
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'Email or password is incorrect.',
  );
  await expect(page).toHaveURL('/login');
});

test('the sign-in screen has no accessibility violations in either theme', async ({ page }) => {
  for (const theme of ['dark', 'light']) {
    await page.addInitScript((name) => {
      localStorage.setItem('zappyo:admin-theme:v1', name);
    }, theme);
    await page.goto('/login');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
