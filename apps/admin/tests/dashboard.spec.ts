/**
 * P1-AD-20: the welcome dashboard against the real API. It greets the admin, names their role, and offers
 * a shortcut for each section their permissions open. Axe finds nothing in either theme.
 */
import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';

function shortcuts(page: Page) {
  return page.getByRole('region', { name: 'Where to go' }).getByRole('link');
}

test('a Super Admin is greeted and can open each section from its shortcut', async ({
  page,
  context,
}) => {
  const admin = await createTestAdmin();
  await signInThroughApi(context, admin);
  await page.goto('/');

  await expect(
    page.getByRole('heading', { level: 1, name: `Welcome, ${admin.displayName}` }),
  ).toBeVisible();
  await expect(page.getByText('Your role: Super Admin.')).toBeVisible();
  await expect(shortcuts(page)).toHaveCount(8);

  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Games/ })
    .click();
  await expect(page).toHaveURL(/\/games$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Categories/ })
    .click();
  await expect(page).toHaveURL(/\/categories$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Tags/ })
    .click();
  await expect(page).toHaveURL(/\/tags$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Media/ })
    .click();
  await expect(page).toHaveURL(/\/media$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Roles/ })
    .click();
  await expect(page).toHaveURL(/\/system\/roles$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^Settings/ })
    .click();
  await expect(page).toHaveURL(/\/system\/settings\/games$/);
  await page.goBack();
  await page
    .getByRole('region', { name: 'Where to go' })
    .getByRole('link', { name: /^My account/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'My account' })).toBeVisible();
});

test('an admin who cannot manage admins sees only Games and My account', async ({
  page,
  context,
}) => {
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));
  await page.goto('/');
  await expect(shortcuts(page)).toHaveCount(2);
  await expect(shortcuts(page).nth(0)).toHaveText(/Games/);
  await expect(shortcuts(page).nth(1)).toHaveText(/My account/);
});

test('the dashboard passes axe in both themes', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  await page.goto('/');
  await expect(shortcuts(page)).toHaveCount(8);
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
