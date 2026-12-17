/**
 * Scenario 11, "Admin unpublishes the game" (kyp/testing.md section 4); the rest of scenario 12 (the game
 * page and the game host) is P3-PL-04. The admin side is P2-AD-21 (kyp/adminpanel/game-management-flow.md
 * Step 12). A published game is hidden from the Publication tab and the public game resource stops
 * answering for it at once, and the website's category page and search stop listing it (P3-AD-09);
 * published again, it answers and is listed again; archived, it is gone again.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { createTestGame, deleteTestGames } from '../fixtures/game-builds';
import {
  confirmStatusAction,
  createTestCategory,
  deleteTestCategories,
  makeTestGameReady,
  openPublication,
  publicGameStatus,
  uploadGameImage,
} from '../fixtures/publication';
import { expectGameOnLists, openWebsite } from '../fixtures/public-site';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('hiding a published game takes it off the public routes at once', async ({
  page,
  context,
}) => {
  test.setTimeout(240_000);
  const suffix = randomBytes(3).toString('hex');
  const title = `Hide Game ${suffix}`;
  const imageId = await uploadGameImage(page);
  const category = await createTestCategory(page, { name: `Scenario 11 ${suffix}` });
  const game = await createTestGame(page, title, [category.id]);
  await makeTestGameReady(page, game.id, imageId);

  await openPublication(page, game.id);
  await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
  await expect(page.getByText('Game published')).toBeVisible();
  expect(await publicGameStatus(game.slug)).toBe(200);
  const site = await openWebsite(context);
  const lists = { categorySlug: category.slug, searchText: suffix };
  await expectGameOnLists(site, game, { ...lists, listed: true });

  await confirmStatusAction(page, 'Hide', `Hide '${title}'?`, 'Hide game');
  await expect(page.getByText('Game hidden')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View on site (opens in a new tab)' })).toBeHidden();
  expect(await publicGameStatus(game.slug)).toBe(404);
  await expectGameOnLists(site, game, { ...lists, listed: false });

  await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
  // The first toast may still be on screen.
  await expect(page.getByText('Game published').last()).toBeVisible();
  expect(await publicGameStatus(game.slug)).toBe(200);
  await expectGameOnLists(site, game, { ...lists, listed: true });

  await confirmStatusAction(page, 'Archive', `Archive '${title}'?`, 'Archive game');
  await expect(page.getByText('Game archived')).toBeVisible();
  expect(await publicGameStatus(game.slug)).toBe(404);
});
