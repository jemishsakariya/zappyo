/**
 * P2-AD-08: the tags screen in a real browser, against the real API. Each test makes its own tags (and
 * games) and works on the table searched for them, as the shared database holds other tests' tags too.
 * A tag is created and renamed in the dialog, a duplicate slug is refused on the slug field, a merge gives
 * every game the target once and removes the source, and a delete takes the tag off its games. axe passes
 * on the table, the dialog and the merge dialog.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestGame, deleteTestGames, readTestGame } from './support/games';
import { waitForHydration } from './support/hydration';
import { createTestTag, deleteTestTags, findTestTag } from './support/tags';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

const table = (page: Page) => page.getByRole('table', { name: 'Tags' });

/** The tag's name in the table, which opens its edit dialog. */
const nameButton = (page: Page, name: string) =>
  table(page).getByRole('button', { name, exact: true });

/** Opens the tags table searched for `text`. */
async function openTags(page: Page, text: string): Promise<void> {
  await page.goto(`/tags?q=${encodeURIComponent(text)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Tags' })).toBeVisible();
  await waitForHydration(page.getByRole('main'));
}

/** Opens a row's menu and picks an action; returns the dialog it opens. */
async function openFromMenu(page: Page, name: string, action: string) {
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: action }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  return dialog;
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

// Games first, so no test game holds a tag while the tags are deleted.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestTags);

test('a tag is created and renamed in the dialog, and a taken slug is refused', async ({
  page,
}) => {
  const id = suffix();
  await createTestTag(page, `Taken ${id}`);
  await openTags(page, id);
  await expect(nameButton(page, `Taken ${id}`)).toBeVisible();

  await page.getByRole('button', { name: 'New tag' }).click();
  const dialog = page.getByRole('dialog', { name: 'New tag' });
  await dialog.getByLabel('Name (required)').fill(`Fresh ${id}`);
  await expect(dialog.getByLabel('Slug (required)')).toHaveValue(`fresh-${id}`);
  // Another tag's slug: refused on the slug field, and the dialog stays.
  await dialog.getByLabel('Slug (required)').fill(`taken-${id}`);
  await dialog.getByRole('button', { name: 'Create tag' }).click();
  await expect(dialog.getByLabel('Slug (required)')).toHaveAttribute('aria-invalid', 'true');
  await dialog.getByLabel('Slug (required)').fill(`fresh-${id}`);
  await dialog.getByRole('button', { name: 'Create tag' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Tag created')).toBeVisible();
  const fresh = nameButton(page, `Fresh ${id}`);
  await expect(fresh).toBeVisible();
  await expect(table(page).getByText(`/tag/fresh-${id}`)).toBeVisible();
  expect(await findTestTag(page, `Fresh ${id}`)).not.toBeNull();

  await fresh.click();
  const edit = page.getByRole('dialog', { name: `Edit "Fresh ${id}"` });
  await edit.getByLabel('Name (required)').fill(`Renamed ${id}`);
  await edit.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(edit).toBeHidden();
  await expect(page.getByText('Tag saved')).toBeVisible();
  await expect(nameButton(page, `Renamed ${id}`)).toBeVisible();

  // Still renamed after a reload.
  await openTags(page, id);
  await expect(nameButton(page, `Renamed ${id}`)).toBeVisible();
  await expect(nameButton(page, `Fresh ${id}`)).toHaveCount(0);
});

test('merging gives every game the target tag once and removes the source', async ({ page }) => {
  const id = suffix();
  const source = await createTestTag(page, `Merge from ${id}`);
  const target = await createTestTag(page, `Merge into ${id}`);
  const onlySource = await createTestGame(page, `Only source ${id}`, [], [source.id]);
  const inBoth = await createTestGame(page, `In both ${id}`, [], [source.id, target.id]);

  await openTags(page, id);
  const dialog = await openFromMenu(page, `Merge from ${id}`, 'Merge into another tag…');
  await dialog.getByLabel('Find the tag to merge into').fill(`into ${id}`);
  await dialog.getByRole('radio', { name: new RegExp(`Merge into ${id}`) }).check();
  await expect(dialog).toContainText(
    `Games tagged "Merge from ${id}" get "Merge into ${id}" instead`,
  );
  const confirm = dialog.getByRole('button', { name: 'Merge tags' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel(`Type "Merge from ${id}" to confirm`).fill(`Merge from ${id}`);
  await confirm.click();

  await expect(page.getByText(`Merge from ${id} merged into Merge into ${id}`)).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(nameButton(page, `Merge from ${id}`)).toHaveCount(0);
  for (const game of [onlySource, inBoth]) {
    expect((await readTestGame(page, game.id)).tags.map((tag) => tag.id)).toEqual([target.id]);
  }
});

test('deleting a tag takes it off its games', async ({ page }) => {
  const id = suffix();
  const doomed = await createTestTag(page, `Delete me ${id}`);
  const game = await createTestGame(page, `Tagged game ${id}`, [], [doomed.id]);

  await openTags(page, id);
  const dialog = await openFromMenu(page, `Delete me ${id}`, 'Delete…');
  await dialog.getByRole('button', { name: 'Delete tag' }).click();
  await expect(page.getByText(`Delete me ${id} deleted`)).toBeVisible();
  await expect(nameButton(page, `Delete me ${id}`)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Tags' })).toBeFocused();
  expect((await readTestGame(page, game.id)).tags).toEqual([]);
});

test('the table, the tag dialog and the merge dialog pass axe', async ({ page }) => {
  const id = suffix();
  await createTestTag(page, `Axe one ${id}`);
  await createTestTag(page, `Axe two ${id}`);
  await openTags(page, id);
  await expect(nameButton(page, `Axe two ${id}`)).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await nameButton(page, `Axe one ${id}`).click();
  const edit = page.getByRole('dialog', { name: `Edit "Axe one ${id}"` });
  await expect(edit.getByLabel('Name (required)')).toHaveValue(`Axe one ${id}`);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await edit.getByRole('button', { name: 'Cancel' }).click();
  await expect(edit).toBeHidden();

  const merge = await openFromMenu(page, `Axe one ${id}`, 'Merge into another tag…');
  await merge.getByLabel('Find the tag to merge into').fill(id);
  await merge.getByRole('radio', { name: new RegExp(`Axe two ${id}`) }).check();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
