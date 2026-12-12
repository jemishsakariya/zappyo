/**
 * P2-AD-10: creating a game in a real browser, against the real API. New game on the table opens the form;
 * the slug follows the title; an external game opens on its Game configuration tab and a ZIP game on its
 * Builds tab, where the editor shows the new game (P2-AD-11). A slug another game uses
 * is refused on the slug field with a free one to try. axe passes on the form, with and without the error.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestGame, deleteTestGames, readTestGame, trackTestGame } from './support/games';
import { waitForHydration } from './support/hydration';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

/** The id of the game in an editor address: `/games/<id>/<tab>`. */
function gameIdIn(url: string): string {
  const match = /\/games\/([0-9a-f-]{36})\/[a-z]+$/.exec(new URL(url).pathname);
  if (match?.[1] === undefined) {
    throw new Error(`Not a game editor address: ${url}`);
  }
  return match[1];
}

/** Opens the form from New game on the table. */
async function openForm(page: Page): Promise<void> {
  await page.goto('/games');
  await waitForHydration(page.getByRole('main'));
  await page.getByRole('link', { name: 'New game' }).first().click();
  await expect(page).toHaveURL(/\/games\/new$/);
  await expect(page.getByRole('heading', { level: 1, name: 'New game' })).toBeVisible();
  await waitForHydration(page.getByRole('main'));
}

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test.afterEach(deleteTestGames);

test('an external game is created as a draft and opens on its Game configuration tab', async ({
  page,
}) => {
  const id = suffix();
  await openForm(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.getByLabel('Title (required)').fill(`Outside Game ${id}`);
  await expect(page.getByLabel('Slug (required)')).toHaveValue(`outside-game-${id}`);
  await page.getByRole('radio', { name: 'External URL' }).check();
  await page.getByRole('button', { name: 'Create game' }).click();

  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}\/configuration$/);
  const gameId = gameIdIn(page.url());
  trackTestGame(page, gameId);
  await expect(page.getByRole('heading', { level: 1, name: `Outside Game ${id}` })).toBeVisible();
  await expect(
    page.getByRole('form', { name: 'Game setup' }).getByRole('radio', { name: /External URL/ }),
  ).toBeChecked();
  await expect(page.getByRole('form', { name: 'Game address' })).toBeVisible();
  const game = await readTestGame(page, gameId);
  expect(game).toMatchObject({
    slug: `outside-game-${id}`,
    status: 'DRAFT',
    integrationMethod: 'EXTERNAL_URL',
  });
});

test('a taken slug is refused on the slug field with a free one, which then works', async ({
  page,
}) => {
  const id = suffix();
  await createTestGame(page, `Taken ${id}`, []);
  await openForm(page);

  await page.getByLabel('Title (required)').fill(`Taken ${id}`);
  await page.getByRole('button', { name: 'Create game' }).click();
  const slug = page.getByLabel('Slug (required)');
  await expect(slug).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText(`Another game already uses this slug. Try "taken-${id}-2".`),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/games\/new$/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await slug.fill(`taken-${id}-2`);
  await page.getByRole('button', { name: 'Create game' }).click();
  await expect(page).toHaveURL(/\/games\/[0-9a-f-]{36}\/builds$/);
  const gameId = gameIdIn(page.url());
  trackTestGame(page, gameId);
  await expect(page.getByRole('heading', { level: 1, name: `Taken ${id}` })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Builds' })).toContainText('None yet');
  const game = await readTestGame(page, gameId);
  expect(game).toMatchObject({ slug: `taken-${id}-2`, integrationMethod: 'ZIP_UPLOAD' });
});
