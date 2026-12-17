/**
 * P2-AD-12: the game editor's Basic tab in a real browser, against the real API. Every field saves and
 * comes back the same after a reload, with categories (one primary) and tags chosen with their pickers.
 * A published game warns before its slug changes. A save made from an older version opens the
 * stale-update dialog. Without `games.edit` the fields are read only. axe passes on each.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestCategory, csrfToken, deleteTestCategories } from './support/categories';
import {
  createTestGame,
  deleteTestGames,
  markTestGamePublished,
  readTestGame,
} from './support/games';
import { waitForHydration } from './support/hydration';
import { typeInEditor } from './support/rich-text-typing';
import { createTestTag, deleteTestTags } from './support/tags';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

const form = (page: Page) => page.getByRole('form', { name: 'Basic' });
const saveButton = (page: Page) => form(page).getByRole('button', { name: 'Save' });
const primaryGroup = (page: Page) => form(page).getByRole('group', { name: 'Primary category' });
const chosenTags = (page: Page) => form(page).getByRole('list', { name: 'Chosen tags' });

async function openBasic(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/basic`);
  await expect(form(page)).toBeVisible();
  await waitForHydration(page.getByRole('main'));
}

// Games first: a category that still has games cannot be deleted.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);
test.afterEach(deleteTestTags);

test.describe('with games.edit', () => {
  test.beforeEach(async ({ context }) => {
    await signInThroughApi(context, await createTestAdmin());
  });

  test('every field saves and comes back the same after a reload', async ({ page }) => {
    const id = suffix();
    const racing = await createTestCategory(page, { name: `Racing ${id}` });
    const karts = await createTestCategory(page, { name: `Karts ${id}`, parentId: racing.id });
    const fast = await createTestTag(page, `Fast ${id}`);
    const cars = await createTestTag(page, `Cars ${id}`);
    const game = await createTestGame(page, `Basic Game ${id}`, [racing.id], [fast.id]);
    await openBasic(page, game.id);

    await expect(primaryGroup(page).getByRole('radio', { name: `Racing ${id}` })).toBeChecked();
    await expect(chosenTags(page)).toHaveText(`Fast ${id}`);
    await expect(saveButton(page)).toBeDisabled();
    await expectNoAxeViolations(page);

    await form(page).getByLabel('Title (required)').fill(`Kart Game ${id}`);
    await expect(form(page).getByLabel('Slug (required)')).toHaveValue(`kart-game-${id}`);
    await form(page).getByLabel('Short description').fill('Race the karts around three tracks.');
    await form(page).getByRole('textbox', { name: 'Long description' }).click();
    await typeInEditor(page, 'Five tracks and a ghost.');

    await form(page)
      .getByLabel('Add a category')
      .selectOption({ label: `Racing ${id} / Karts ${id}` });
    await form(page).getByRole('button', { name: 'Add category' }).click();
    await primaryGroup(page)
      .getByRole('radio', { name: `Racing ${id} / Karts ${id}` })
      .check();
    await form(page)
      .getByRole('button', { name: `Remove Fast ${id}` })
      .click();
    await form(page).getByLabel('Find a tag to add').fill(`Cars ${id}`);
    await form(page)
      .getByRole('button', { name: `Add Cars ${id}` })
      .click();

    await form(page).getByLabel('Developer', { exact: true }).fill('Kart Studio');
    await form(page).getByLabel("Developer's website").fill('https://karts.example.test');
    await form(page).getByLabel('Publisher').fill('Kart Co');
    await form(page).getByLabel('Release date').fill('2026-12-24');
    await form(page).getByLabel('Language (required)').fill('pt-BR');
    await form(page).getByLabel('Age classification (required)').selectOption({ label: 'Teen' });
    await form(page).getByLabel('Licensing information').fill('Licensed to Zappyo for the web.');
    await form(page).getByLabel('We have the right to distribute this game').check();
    await expectNoAxeViolations(page);

    await saveButton(page).click();
    await expect(page.getByText('Game saved')).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    await expect(page.getByRole('heading', { level: 1, name: `Kart Game ${id}` })).toBeVisible();
    await expect(page.getByText(`/games/kart-game-${id}`, { exact: true })).toBeVisible();

    const saved = await readTestGame(page, game.id);
    expect(saved.slug).toBe(`kart-game-${id}`);
    expect(saved.primaryCategoryId).toBe(karts.id);
    expect(saved.categories.map((category) => category.id).sort()).toEqual(
      [racing.id, karts.id].sort(),
    );
    expect(saved.tags.map((tag) => tag.id)).toEqual([cars.id]);

    await page.reload();
    await expect(form(page)).toBeVisible();
    await expect(form(page).getByLabel('Title (required)')).toHaveValue(`Kart Game ${id}`);
    await expect(form(page).getByLabel('Slug (required)')).toHaveValue(`kart-game-${id}`);
    await expect(form(page).getByLabel('Short description')).toHaveValue(
      'Race the karts around three tracks.',
    );
    await expect(form(page).getByRole('textbox', { name: 'Long description' })).toHaveText(
      'Five tracks and a ghost.',
    );
    await expect(
      primaryGroup(page).getByRole('radio', { name: `Racing ${id} / Karts ${id}` }),
    ).toBeChecked();
    await expect(
      primaryGroup(page).getByRole('radio', { name: `Racing ${id}`, exact: true }),
    ).not.toBeChecked();
    await expect(chosenTags(page)).toHaveText(`Cars ${id}`);
    await expect(form(page).getByLabel('Developer', { exact: true })).toHaveValue('Kart Studio');
    await expect(form(page).getByLabel("Developer's website")).toHaveValue(
      'https://karts.example.test',
    );
    await expect(form(page).getByLabel('Publisher')).toHaveValue('Kart Co');
    await expect(form(page).getByLabel('Release date')).toHaveValue('2026-12-24');
    await expect(form(page).getByLabel('Language (required)')).toHaveValue('pt-BR');
    await expect(form(page).getByLabel('Age classification (required)')).toHaveValue('TEEN');
    await expect(form(page).getByLabel('Licensing information')).toHaveValue(
      'Licensed to Zappyo for the web.',
    );
    await expect(form(page).getByLabel('We have the right to distribute this game')).toBeChecked();
    await expect(saveButton(page)).toBeDisabled();
  });

  test('a published game warns before its slug changes', async ({ page }) => {
    const id = suffix();
    const game = await createTestGame(page, `Live Basic ${id}`, []);
    await markTestGamePublished(game.id);
    await openBasic(page, game.id);

    const warning = page.getByText(
      'This is live on the website. Saving a new slug moves it to a new address, and the old address redirects to it.',
    );
    await expect(warning).toHaveCount(0);
    await form(page).getByLabel('Slug (required)').fill(`live-basic-${id}-new`);
    await expect(warning).toBeVisible();
    await expectNoAxeViolations(page);
    await form(page).getByLabel('Slug (required)').fill(game.slug);
    await expect(warning).toHaveCount(0);
  });

  test('a save made from an older version opens the stale-update dialog', async ({ page }) => {
    const id = suffix();
    const game = await createTestGame(page, `Stale Basic ${id}`, []);
    await openBasic(page, game.id);

    // Someone else saves the game meanwhile.
    const elsewhere = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: { publisher: 'Someone Else', updatedAt: game.updatedAt },
    });
    expect(elsewhere.status()).toBe(200);

    await form(page).getByLabel('Developer', { exact: true }).fill('My Studio');
    await saveButton(page).click();
    const dialog = page.getByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Developer:');
    await expect(dialog).toContainText('My Studio');
    await expectNoAxeViolations(page);

    await dialog.getByRole('button', { name: 'Load the latest version' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(form(page).getByLabel('Publisher')).toHaveValue('Someone Else');
    await expect(form(page).getByLabel('Developer', { exact: true })).toHaveValue('');

    await form(page).getByLabel('Developer', { exact: true }).fill('My Studio');
    await saveButton(page).click();
    await expect(page.getByText('Game saved')).toBeVisible();
  });
});

test('without games.edit the Basic tab is read only', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  const id = suffix();
  const racing = await createTestCategory(page, { name: `Viewed Racing ${id}` });
  const game = await createTestGame(page, `Viewed Basic ${id}`, [racing.id]);
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));

  await openBasic(page, game.id);
  await expect(form(page).getByLabel('Title (required)')).toHaveAttribute('readonly', '');
  await expect(form(page).getByLabel('Age classification (required)')).toBeDisabled();
  await expect(
    primaryGroup(page).getByRole('radio', { name: `Viewed Racing ${id}` }),
  ).toBeDisabled();
  await expect(form(page).getByRole('button', { name: /^(Save|Remove|Add )/ })).toHaveCount(0);
  await expect(form(page).getByLabel('Find a tag to add')).toHaveCount(0);
  await expectNoAxeViolations(page);

  // The super admin cleans up after the test.
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin());
});
