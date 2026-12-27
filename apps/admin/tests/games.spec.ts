/**
 * P2-AD-09: the game table in a real browser, against the real API. Each test makes its own draft games
 * and works on the table searched for them, as the shared database holds other tests' games too. A filter
 * lives in the URL, so opening a game and pressing Back returns the same filtered page; a bulk publish of
 * games that are not ready lists each one with what it is missing. axe passes on the filtered table and on
 * the results dialog.
 *
 * P2-AD-25: Set category puts the chosen games in a new category, which their category column then shows;
 * a game moved to the bin meanwhile is listed with the API's reason.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestCategory, csrfToken, deleteTestCategories } from './support/categories';
import { createTestGame, deleteTestGames } from './support/games';
import { waitForHydration } from './support/hydration';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

const table = (page: Page) => page.getByRole('table', { name: 'Games' });

/** Opens the game table searched for `text`. */
async function openGames(page: Page, text: string): Promise<void> {
  await page.goto(`/games?q=${encodeURIComponent(text)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Games' })).toBeVisible();
  await waitForHydration(page.getByRole('main'));
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test('a filter stays in the URL: open a game, press Back, and the same filtered page returns', async ({
  page,
}) => {
  const id = suffix();
  const category = await createTestCategory(page, { name: `Filter category ${id}` });
  await createTestGame(page, `In category ${id}`, [category.id]);
  await createTestGame(page, `Elsewhere ${id}`, []);

  await openGames(page, id);
  await expect(table(page).getByRole('link', { name: `Elsewhere ${id}` })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Category', exact: true })
    .selectOption({ label: `Filter category ${id}` });
  await expect(page).toHaveURL(new RegExp(`categoryId=${category.id}`));
  await expect(table(page).getByRole('link', { name: `Elsewhere ${id}` })).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: `Remove Category: Filter category ${id}` }),
  ).toBeVisible();

  await table(page)
    .getByRole('link', { name: `In category ${id}` })
    .click();
  // The game's address opens the editor on its first tab.
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}\/basic$/);
  await expect(page.getByRole('heading', { level: 1, name: `In category ${id}` })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`categoryId=${category.id}`));
  await expect(page.getByRole('combobox', { name: 'Category', exact: true })).toHaveValue(
    category.id,
  );
  await expect(table(page).getByRole('link', { name: `In category ${id}` })).toBeVisible();
  await expect(table(page).getByRole('link', { name: `Elsewhere ${id}` })).toHaveCount(0);
});

test('publishing games that are not ready lists each one with what it is missing', async ({
  page,
}) => {
  const id = suffix();
  await createTestGame(page, `Not ready one ${id}`, []);
  await createTestGame(page, `Not ready two ${id}`, []);

  await openGames(page, id);
  await page.getByRole('checkbox', { name: `Select Not ready one ${id}` }).check();
  await page.getByRole('checkbox', { name: `Select Not ready two ${id}` }).check();
  const bar = page.getByRole('region', { name: 'Bulk actions' });
  await expect(bar).toContainText('2 selected');
  await bar.getByRole('button', { name: 'Publish' }).click();
  const confirm = page.getByRole('alertdialog', { name: 'Publish 2 games?' });
  await confirm.getByRole('button', { name: 'Publish 2 games' }).click();

  const results = page.getByRole('dialog', { name: '0 of 2 games published' });
  await expect(results).toBeVisible();
  const refused = results.getByRole('list', { name: 'Games not changed' }).getByRole('listitem');
  await expect(refused).toHaveCount(2);
  await expect(refused.first()).toContainText('Missing:');
  await expect(refused.first()).toContainText('icon');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await results.getByRole('button', { name: 'Done' }).click();
  await expect(results).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'Games' })).toBeFocused();
  // Still drafts.
  await expect(table(page).getByText('Draft')).toHaveCount(2);
});

test('the filtered table passes axe', async ({ page }) => {
  const id = suffix();
  await createTestGame(page, `Axe game ${id}`, []);
  await openGames(page, id);
  await page
    .getByRole('combobox', { name: 'Status', exact: true })
    .selectOption({ label: 'Draft' });
  await expect(page).toHaveURL(/status=DRAFT/);
  await expect(table(page).getByRole('link', { name: `Axe game ${id}` })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('Set category puts the chosen games in a category, and lists a game the API refused', async ({
  page,
}) => {
  const id = suffix();
  const old = await createTestCategory(page, { name: `Old category ${id}` });
  await createTestCategory(page, { name: `New category ${id}` });
  await createTestGame(page, `Sorted one ${id}`, [old.id]);
  await createTestGame(page, `Sorted two ${id}`, []);
  const gone = await createTestGame(page, `Sorted gone ${id}`, []);

  await openGames(page, id);
  for (const title of [`Sorted one ${id}`, `Sorted two ${id}`, `Sorted gone ${id}`]) {
    await page.getByRole('checkbox', { name: `Select ${title}` }).check();
  }
  // Another admin moves one of the chosen games to the bin meanwhile.
  const binned = await page.request.delete(`/api/v1/admin/games/${gone.id}`, {
    headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
  });
  expect(binned.status()).toBe(204);

  const bar = page.getByRole('region', { name: 'Bulk actions' });
  await bar.getByRole('button', { name: 'Set category' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Set the category of 3 games' });
  const send = dialog.getByRole('button', { name: 'Set category' });
  await expect(send).toBeDisabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const category = dialog.getByRole('combobox', { name: 'Category' });
  if (await page.evaluate(() => CSS.supports('appearance: base-select'))) {
    // Esc closes the open list and leaves the dialog (FE-0038).
    await category.click();
    await expect(category.getByRole('option', { name: `New category ${id}` })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(category.getByRole('option', { name: `New category ${id}` })).toBeHidden();
    await expect(dialog).toBeVisible();
  }
  await category.selectOption({ label: `New category ${id}` });
  await send.click();

  const results = page.getByRole('dialog', { name: `2 of 3 games put in New category ${id}` });
  await expect(results).toBeVisible();
  const refused = results.getByRole('list', { name: 'Games not changed' }).getByRole('listitem');
  await expect(refused).toHaveCount(1);
  await expect(refused).toContainText(`Sorted gone ${id}`);
  await results.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Games' })).toBeFocused();

  // The category column shows the new primary category; the game in the bin has left the table.
  for (const title of [`Sorted one ${id}`, `Sorted two ${id}`]) {
    await expect(table(page).getByRole('row').filter({ hasText: title })).toContainText(
      `New category ${id}`,
    );
  }
  await expect(table(page).getByRole('link', { name: `Sorted gone ${id}` })).toHaveCount(0);
});
