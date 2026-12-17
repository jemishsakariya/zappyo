/**
 * Scenario 2, "Admin creates a category" (kyp/testing.md section 4; the admin side is P2-AD-05 and
 * P2-AD-06, kyp/adminpanel/game-management-flow.md Step 1). The category is made in the panel's own form,
 * from the New category button on the tree, and then shows in the tree and is offered on a game's Basic
 * tab, where the game is put in it.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';
import { trackTestCategory } from '@admin-tests/categories';
import { readTestGame } from '@admin-tests/games';
import { waitForHydration } from '@admin-tests/hydration';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { createTestGame, deleteTestGames } from '../fixtures/game-builds';
import { deleteTestCategories } from '../fixtures/publication';

// Games first: a category that still has games cannot be deleted.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a category made in the form shows in the tree and takes a game', async ({ page }) => {
  test.slow();
  const suffix = randomBytes(3).toString('hex');
  const name = `Scenario Two ${suffix}`;

  await page.goto('/categories');
  // The page header's link (an empty tree offers a second one).
  const newCategory = page.getByRole('link', { name: 'New category' }).first();
  await waitForHydration(newCategory);
  await newCategory.click();
  await expect(page).toHaveURL(/\/categories\/new$/u);
  const nameField = page.getByLabel('Name (required)');
  await waitForHydration(nameField);
  await nameField.fill(name);
  await expect(page.getByLabel('Slug (required)')).toHaveValue(`scenario-two-${suffix}`);
  await page.getByRole('button', { name: 'Create category' }).click();

  await expect(page.getByText('Category created')).toBeVisible();
  await expect(page).toHaveURL(/\/categories\/[0-9a-f-]{36}$/u);
  const categoryId = new URL(page.url()).pathname.split('/').at(-1) ?? '';
  trackTestCategory(page, categoryId);

  await page.goto('/categories');
  const row = page
    .getByRole('list', { name: 'Categories' })
    .getByRole('listitem')
    .filter({ hasText: name });
  await expect(row).toHaveAttribute('data-depth', '0');

  // A game is put in it from the Basic tab, as its primary category.
  const game = await createTestGame(page, `Category Game ${suffix}`, []);
  await page.goto(`/games/${game.id}/basic`);
  const form = page.getByRole('form', { name: 'Basic' });
  await expect(form).toBeVisible();
  await waitForHydration(page.getByRole('main'));
  await form.getByLabel('Add a category').selectOption({ label: name });
  await form.getByRole('button', { name: 'Add category' }).click();
  await form.getByRole('group', { name: 'Primary category' }).getByRole('radio', { name }).check();
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Game saved')).toBeVisible();

  const saved = await readTestGame(page, game.id);
  expect(saved.primaryCategoryId).toBe(categoryId);
  expect(saved.categories.map((category) => category.id)).toEqual([categoryId]);
});
