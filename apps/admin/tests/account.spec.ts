/**
 * P1-AD-19: My account against the real API. Changing the password signs out the admin's other sessions
 * (a second browser) and keeps this one, which can still save changes with its new token. "Sign out other
 * sessions" does the same without a new password. A new name shows in the account menu at once. Axe finds
 * nothing in either theme.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi, type TestAdmin } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { waitForHydration } from './support/hydration';

/** A second browser for the same admin: its own cookies, signed in through the API. */
async function secondBrowser(
  browser: Browser,
  admin: TestAdmin,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext();
  await signInThroughApi(context, admin);
  const page = await context.newPage();
  await page.goto('/account');
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();
  return { context, page };
}

function sessionsSection(page: Page) {
  return page.getByRole('region', { name: 'Where you are signed in' });
}

/** The panel sends a signed-out browser to the sign-in page on its next page load. */
async function expectSignedOut(page: Page): Promise<void> {
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
}

test('changing the password signs out the other browser and keeps this one', async ({
  page,
  context,
  browser,
}) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  const other = await secondBrowser(browser, admin);

  await page.goto('/account');
  await expect(sessionsSection(page).getByRole('listitem')).toHaveCount(2);
  await expect(sessionsSection(page).getByText('This device')).toHaveCount(1);

  const form = page.getByRole('form', { name: 'Change password' });
  const newPassword = `new pass ${randomBytes(6).toString('hex')}`;
  await form.getByLabel('Current password').fill(admin.password);
  await form.getByLabel('New password', { exact: true }).fill(newPassword);
  await form.getByLabel('Type the new password again').fill(newPassword);
  await form.getByRole('button', { name: 'Change password' }).click();
  await expect(
    page.getByText('Password changed. Your other sessions are signed out.'),
  ).toBeVisible();
  await expect(sessionsSection(page).getByRole('listitem')).toHaveCount(1);
  await expect(
    sessionsSection(page).getByText('You are not signed in anywhere else.'),
  ).toBeVisible();

  await expectSignedOut(other.page);
  await other.context.close();

  // This browser has a new session token: it stays signed in and its next change goes through.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();
  const name = page.getByLabel('Name (required)');
  await waitForHydration(name);
  await name.fill('Renamed After Password');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('Name saved')).toBeVisible();
});

test('"Sign out other sessions" ends the other browser at once', async ({
  page,
  context,
  browser,
}) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  const other = await secondBrowser(browser, admin);

  await page.goto('/account');
  await sessionsSection(page).getByRole('button', { name: 'Sign out other sessions' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Sign out your other sessions?' });
  await dialog.getByRole('button', { name: 'Sign out others' }).click();
  await expect(page.getByText('Your other sessions are signed out.')).toBeVisible();
  await expect(sessionsSection(page).getByRole('listitem')).toHaveCount(1);

  await expectSignedOut(other.page);
  await other.context.close();
});

test('a new name shows in the account menu at once', async ({ page, context }) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  await page.goto('/account');
  await expect(
    page.getByRole('button', { name: `Account menu for ${admin.displayName}` }),
  ).toBeVisible();

  // The sessions list loads in the browser: once it shows, the form is hydrated and typing sticks.
  await expect(sessionsSection(page).getByText('This device')).toBeVisible();
  const newName = `Admin ${randomBytes(3).toString('hex')}`;
  await page.getByLabel('Name (required)').fill(newName);
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('button', { name: 'Save name' }).click();

  await expect(page.getByText('Name saved')).toBeVisible();
  await expect(page.getByRole('button', { name: `Account menu for ${newName}` })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Name (required)')).toHaveValue(newName);
});

test('My account passes axe in both themes', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/account');
  await expect(sessionsSection(page).getByText('This device')).toBeVisible();
  await expect(
    page.getByRole('region', { name: /Two-factor sign-in/ }).getByText('Off'),
  ).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await page.waitForFunction(() =>
      document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
    );
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  }
});
