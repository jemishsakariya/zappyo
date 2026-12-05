/**
 * P1-AD-17: the admin users screens against the real API. A Super Admin invites a new admin, who sets a
 * password from the emailed link, signs in and turns two-factor on; the account actions ask first and
 * report back; your own account offers no actions; axe finds nothing in either theme.
 */
import AxeBuilder from '@axe-core/playwright';
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import {
  createTestAdmin,
  latestEmailLink,
  resetSignInLimits,
  signInThroughApi,
  totpCode,
} from './support/admin-accounts';

async function waitForTransitions(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
}

async function expectNoAxeViolations(page: Page, within?: string): Promise<void> {
  await waitForTransitions(page);
  const builder = new AxeBuilder({ page });
  const results = await (within === undefined ? builder : builder.include(within)).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

function accountSection(page: Page) {
  return page.getByRole('region', { name: 'Account' });
}

test.beforeEach(async () => {
  await resetSignInLimits();
});

test('a Super Admin invites an admin, who sets a password, signs in and turns two-factor on', async ({
  page,
  context,
  browser,
}) => {
  await signInThroughApi(context, await createTestAdmin());
  const label = randomBytes(4).toString('hex');
  const email = `e2e-invite-${label}@zappyo.test`;
  const name = `Invited ${label.slice(0, 4)}`;

  await page.goto('/system/admin-users');
  await expect(page.getByRole('heading', { level: 1, name: 'Admin users' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Invite an admin' }).first().click();
  await expect(page).toHaveURL('/system/admin-users/new');
  await page.getByLabel('Name (required)').fill(name);
  await page.getByLabel('Email (required)').fill(email);
  await page.getByRole('checkbox', { name: 'Game manager' }).check();
  await page.getByRole('button', { name: 'Send invite' }).click();

  await expect(page).toHaveURL(/\/system\/admin-users\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Invite sent' })).toBeVisible();
  await expect(page.getByRole('main').getByText('Invited', { exact: true })).toBeVisible();
  await expect(
    accountSection(page).getByRole('button', { name: 'Send a new invite' }),
  ).toBeVisible();

  // The new admin, in their own browser.
  const invitee = await browser.newContext();
  const theirPage = await invitee.newPage();
  const link = new URL(await latestEmailLink('admin-invite', email, 'inviteUrl'));
  expect(link.pathname).toBe('/reset-password');
  await theirPage.goto(`${link.pathname}${link.search}`);
  const password = `Pass-${randomBytes(9).toString('base64url')}-phrase`;
  await theirPage.getByLabel('New password').fill(password);
  await theirPage.getByLabel('Type it again').fill(password);
  await theirPage.getByRole('button', { name: 'Save the password' }).click();
  await expect(theirPage.getByText('Your password is saved.')).toBeVisible();

  await theirPage.goto('/login');
  await theirPage.getByLabel('Email').fill(email);
  await theirPage.getByLabel('Password').fill(password);
  await theirPage.getByRole('button', { name: 'Sign in' }).click();
  await expect(theirPage.getByRole('heading', { name: `Welcome, ${name}` })).toBeVisible();
  // A Game manager does not manage admins.
  await expect(
    theirPage.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admin users' }),
  ).toHaveCount(0);

  await theirPage.goto('/account/two-factor');
  const key = theirPage.getByRole('main').locator('code');
  await expect(key).not.toBeEmpty();
  const secret = ((await key.textContent()) ?? '').replace(/\s/g, '');
  await theirPage.getByRole('button', { name: 'Next' }).click();
  await theirPage.getByLabel('Six-digit code').pressSequentially(totpCode(secret));
  await theirPage.getByRole('checkbox', { name: 'I have saved these codes' }).check();
  await theirPage.getByRole('button', { name: 'Done' }).click();
  await expect(theirPage.getByText('Two-factor is on.', { exact: true })).toBeVisible();
  await invitee.close();

  // The Super Admin sees the change.
  await page.reload();
  await expect(page.getByRole('main').getByText('Active', { exact: true })).toBeVisible();
  await expect(accountSection(page)).toContainText('Two-factor is on for this admin.');
  await expect(
    accountSection(page).getByRole('button', { name: 'Reset two-factor' }),
  ).toBeVisible();
});

test('the account actions ask first and report back; disable and enable change the status', async ({
  page,
  context,
}) => {
  await signInThroughApi(context, await createTestAdmin());
  const target = await createTestAdmin({ roles: ['game-manager'] });

  await page.goto('/system/admin-users');
  await page.getByRole('searchbox', { name: 'Search by name or email' }).fill(target.email);
  const link = page.getByRole('link', { name: target.displayName });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: target.displayName })).toBeVisible();

  await accountSection(page).getByRole('button', { name: 'Send a password reset link' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Send link' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: `Reset link sent to ${target.displayName}` }),
  ).toBeVisible();
  expect(await latestEmailLink('admin-password-reset', target.email, 'resetUrl')).toContain(
    '/reset-password?token=',
  );

  await accountSection(page).getByRole('button', { name: 'Disable' }).click();
  const dialog = page.getByRole('alertdialog', { name: `Disable ${target.displayName}?` });
  await expect(dialog).toBeVisible();
  await expectNoAxeViolations(page, '[role=alertdialog]');
  await dialog.getByRole('button', { name: 'Disable admin' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('main').getByText('Disabled', { exact: true })).toBeVisible();

  await accountSection(page).getByRole('button', { name: 'Enable' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Enable admin' }).click();
  await expect(page.getByRole('main').getByText('Active', { exact: true })).toBeVisible();
});

test('your own account offers no actions, and both screens pass axe in both themes', async ({
  page,
  context,
}) => {
  const me = await createTestAdmin();
  await signInThroughApi(context, me);
  await page.goto('/system/admin-users');
  await page.getByRole('searchbox', { name: 'Search by name or email' }).fill(me.email);
  await expect(page.getByRole('link', { name: me.displayName })).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await expectNoAxeViolations(page);
  }

  await page.getByRole('link', { name: me.displayName }).click();
  await expect(accountSection(page)).toContainText('This is your own account.');
  await expect(accountSection(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByLabel('Email (required)')).toHaveAttribute('readonly', '');
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await expectNoAxeViolations(page);
  }
});

test('an admin without the permission is sent to the no-access page', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin({ roles: ['game-manager'] }));
  await page.goto('/system/admin-users');
  await expect(page).toHaveURL(/\/no-access/);
});
