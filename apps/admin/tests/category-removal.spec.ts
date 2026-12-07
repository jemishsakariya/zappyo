/**
 * P2-AD-07: merging and deleting categories in a real browser, against the real API. Each test makes its
 * own categories and games through the API. A merge moves every game to the target (a game in both stays
 * there once) and removes the source; a delete moves the games to the chosen category. axe passes on the
 * merge dialog.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestCategory, deleteTestCategories } from './support/categories';
import { createTestGame, deleteTestGames, readTestGame } from './support/games';
import { waitForHydration } from './support/hydration';

const tree = (page: Page) => page.getByRole('list', { name: 'Categories' });

async function openTree(page: Page): Promise<void> {
  await page.goto('/categories');
  await expect(tree(page)).toBeVisible();
  await waitForHydration(tree(page));
}

/** Opens a row's menu and picks an action; returns the dialog it opens. */
async function openFromMenu(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

/** The row of one category in the tree. */
const rowOf = (page: Page, name: string) =>
  tree(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Move ${name}` }) });

function suffix(): string {
  return randomBytes(3).toString('hex');
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

// Games first: a category with games cannot be deleted without a target.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test('merging moves every game to the target and keeps each one reachable there', async ({
  page,
}) => {
  const id = suffix();
  const source = await createTestCategory(page, { name: `Merge from ${id}` });
  const target = await createTestCategory(page, { name: `Merge into ${id}` });
  const onlySource = await createTestGame(page, `Only source ${id}`, [source.id]);
  const inBoth = await createTestGame(page, `In both ${id}`, [source.id, target.id]);

  await openTree(page);
  await expect(rowOf(page, `Merge from ${id}`)).toContainText('2 games');
  const dialog = await openFromMenu(page, `Merge from ${id}`, 'Merge into another category…');
  await dialog.getByLabel('Merge into (required)').selectOption({ label: `Merge into ${id}` });
  await expect(dialog).toContainText(`2 games move to "Merge into ${id}"`);
  const confirm = dialog.getByRole('button', { name: 'Merge categories' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(`Type "Merge from ${id}" to confirm`).fill(`Merge from ${id}`);
  await confirm.click();

  await expect(page.getByText(`Merge from ${id} merged into Merge into ${id}`)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: `Move Merge from ${id}` })).toHaveCount(0);
  await expect(rowOf(page, `Merge into ${id}`)).toContainText('2 games');

  // Each game is in the target, once, and the target is its primary category.
  for (const game of [onlySource, inBoth]) {
    const merged = await readTestGame(page, game.id);
    expect(merged.categories.map((category) => category.id)).toEqual([target.id]);
    expect(merged.primaryCategoryId).toBe(target.id);
  }
  // Still gone after a reload.
  await openTree(page);
  await expect(page.getByRole('button', { name: `Move Merge from ${id}` })).toHaveCount(0);
});

test('deleting a category with games moves them to the chosen category', async ({ page }) => {
  const id = suffix();
  const doomed = await createTestCategory(page, { name: `Delete me ${id}` });
  const keeper = await createTestCategory(page, { name: `Keeper ${id}` });
  const game = await createTestGame(page, `Moving game ${id}`, [doomed.id]);

  await openTree(page);
  const dialog = await openFromMenu(page, `Delete me ${id}`, 'Delete…');
  await expect(dialog).toContainText('its 1 game move to the category you choose');
  const confirm = dialog.getByRole('button', { name: 'Delete category' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Move its games to (required)').selectOption({ label: `Keeper ${id}` });
  await confirm.click();

  await expect(
    page.getByText(`Delete me ${id} deleted; its games moved to Keeper ${id}`),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: `Move Delete me ${id}` })).toHaveCount(0);
  await expect(rowOf(page, `Keeper ${id}`)).toContainText('1 game');
  expect((await readTestGame(page, game.id)).categories.map((category) => category.id)).toEqual([
    keeper.id,
  ]);
});

test('the merge dialog passes axe', async ({ page }) => {
  const id = suffix();
  await createTestCategory(page, { name: `Axe merge ${id}` });
  await createTestCategory(page, { name: `Axe target ${id}` });
  await openTree(page);
  const dialog = await openFromMenu(page, `Axe merge ${id}`, 'Merge into another category…');
  await dialog.getByLabel('Merge into (required)').selectOption({ label: `Axe target ${id}` });
  await expect(dialog).toContainText('has no games');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
