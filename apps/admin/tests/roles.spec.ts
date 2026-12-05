/**
 * P1-AD-18: roles against the real API. A Super Admin creates a custom role with one permission and gives
 * it to an admin, whose sidebar then shows one item; adding a permission to the role changes that admin's
 * sidebar on their next page. The Super Admin role is shown, not edited; built-in roles cannot be deleted;
 * a held role cannot be deleted; axe finds nothing in either theme.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { searchAdminUsers } from './support/admin-users-list';
import { AxeBuilder } from './support/axe';
import { waitForHydration } from './support/hydration';

async function expectNoAxeViolations(page: Page, within?: string): Promise<void> {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) => !(animation instanceof CSSTransition)),
  );
  const builder = new AxeBuilder({ page });
  const results = await (within === undefined ? builder : builder.include(within)).analyze();
  expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
}

function sidebarLinks(page: Page) {
  return page.getByRole('navigation', { name: 'Main' }).getByRole('link');
}

/** Creates a custom role through the editor and returns its name. */
async function createRole(page: Page, permissions: readonly RegExp[]): Promise<string> {
  const name = `Reader ${randomBytes(3).toString('hex')}`;
  await page.goto('/system/roles');
  await page.getByRole('main').getByRole('link', { name: 'New role' }).first().click();
  await expect(page).toHaveURL('/system/roles/new');
  await page.getByLabel('Name (required)').fill(name);
  for (const permission of permissions) {
    await page.getByRole('checkbox', { name: permission }).check();
  }
  await page.getByRole('button', { name: 'Create role' }).click();
  await expect(page).toHaveURL(/\/system\/roles\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  return name;
}

test('a custom role with one permission shows one sidebar item; more permissions show more', async ({
  page,
  context,
  browser,
}) => {
  await signInThroughApi(context, await createTestAdmin());
  const roleName = await createRole(page, [/See the admin dashboard/]);
  const roleUrl = page.url();

  // Give the role to an admin instead of Game manager.
  const target = await createTestAdmin({ roles: ['game-manager'] });
  await page.goto('/system/admin-users');
  await searchAdminUsers(page, target.email);
  await page.getByRole('link', { name: target.displayName }).click();
  await page.getByRole('checkbox', { name: 'Game manager' }).uncheck();
  await page.getByRole('checkbox', { name: roleName }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Admin saved' })).toBeVisible();

  // The role change ended their sessions, so they sign in again.
  const theirContext = await browser.newContext();
  await signInThroughApi(theirContext, target);
  const theirPage = await theirContext.newPage();
  await theirPage.goto('/');
  await expect(sidebarLinks(theirPage)).toHaveCount(1);
  await expect(sidebarLinks(theirPage)).toHaveText(['Dashboard']);

  // One more permission in the role: their next page shows the System items.
  await page.goto(roleUrl);
  await page.getByRole('checkbox', { name: /Manage admin accounts, roles/ }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Role saved' })).toBeVisible();
  await theirPage.reload();
  await expect(sidebarLinks(theirPage)).toHaveText(['Dashboard', 'Admin users', 'Roles']);
  await theirContext.close();

  // A role someone holds cannot be deleted.
  await page.getByRole('button', { name: 'Delete role' }).click();
  const dialog = page.getByRole('alertdialog', { name: `Delete the role '${roleName}'?` });
  await expect(dialog).toContainText('One admin holds it.');
  await dialog.getByRole('button', { name: 'Delete role' }).click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Admins still hold this role. Take it away from them first.',
  );
});

test('a new role nobody holds can be deleted; built-in roles cannot', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  const roleName = await createRole(page, []);
  await page.getByRole('button', { name: 'Delete role' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete role' }).click();
  await expect(page).toHaveURL('/system/roles');
  await expect(page.getByRole('status').filter({ hasText: `${roleName} deleted` })).toBeVisible();

  await page.getByRole('link', { name: 'Game manager' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Game manager' })).toBeVisible();
  await expect(page.getByRole('main').getByText('Built-in', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete role' })).toHaveCount(0);
});

test('the Super Admin role is shown with every permission and cannot be changed', async ({
  page,
  context,
}) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/system/roles');
  await page.getByRole('link', { name: 'Super Admin' }).click();
  await expect(page.getByText(/always holds every permission/)).toBeVisible();
  const boxes = page.getByRole('checkbox');
  expect(await boxes.count()).toBeGreaterThan(20);
  for (const box of await boxes.all()) {
    await expect(box).toBeChecked();
    await expect(box).toBeDisabled();
  }
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
});

test('the roles list and the role editor pass axe in both themes', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/system/roles');
  await expect(page.getByRole('link', { name: 'Game manager' })).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await expectNoAxeViolations(page);
  }
  await page.goto('/system/roles/new');
  // Create stays off until something changes; with only a description the name error shows.
  await waitForHydration(page.getByLabel('Description'));
  await page.getByLabel('Description').fill('Only the dashboard.');
  await page.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByText('Use at least 2 characters.')).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await expectNoAxeViolations(page);
  }
});
