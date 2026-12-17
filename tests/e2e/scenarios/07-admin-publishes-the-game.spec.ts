/**
 * Scenario 7, "Admin publishes the game" (kyp/testing.md section 4; the admin side is P2-AD-21,
 * kyp/adminpanel/game-management-flow.md Steps 6 and 7). A game with a real build, processed by the worker
 * and made live, and with the rest of what publishing needs filled in through the API, is published from
 * the Publication tab. Until then the public game resource does not know it; once published it answers
 * with the live build, and the website lists it on its category page and finds it in search (P3-AD-09).
 * While a required line is missing, Publish is off and the line links to its tab.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  buildIdOf,
  chooseActivate,
  createTestGame,
  deleteTestGames,
  publicBuildId,
  uploadReadyVersion,
} from '../fixtures/game-builds';
import {
  confirmStatusAction,
  createTestCategory,
  deleteTestCategories,
  fillPublishRequirements,
  missingForPublish,
  openPublication,
  publicGameStatus,
  requiredLines,
  statusActions,
  uploadGameImage,
} from '../fixtures/publication';
import { expectGameOnLists, openWebsite } from '../fixtures/public-site';

test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a game with a live build and every required line is published from the Publication tab', async ({
  page,
  context,
}) => {
  test.setTimeout(360_000);
  const suffix = randomBytes(3).toString('hex');
  const title = `Publish Game ${suffix}`;
  const imageId = await uploadGameImage(page);
  const category = await createTestCategory(page, { name: `Scenario 7 ${suffix}` });
  const game = await createTestGame(page, title, [category.id]);
  await fillPublishRequirements(page, game.id, imageId, { external: false });

  // Without a build, the one missing line links to the Builds tab and Publish is off.
  expect(await missingForPublish(page, game.id)).toEqual(['activeBuild']);
  await openPublication(page, game.id);
  const buildLine = requiredLines(page).filter({ hasText: 'A ready active build' });
  await expect(buildLine).toContainText('Missing');
  await expect(
    statusActions(page).getByRole('button', { name: 'Publish', exact: true }),
  ).toBeDisabled();

  await buildLine.getByRole('link', { name: 'Fix on the Builds tab' }).click();
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/builds$`));
  await uploadReadyVersion(page, 'html5-minimal.zip', 1);
  await chooseActivate(page, 1);
  await page
    .getByRole('alertdialog', { name: `Make version 1 the live version of '${title}'?` })
    .getByRole('button', { name: 'Make live' })
    .click();
  await expect(page.getByText('Version 1 is now live.')).toBeVisible();
  const live = await buildIdOf(page, 1);
  expect(await publicGameStatus(game.slug)).toBe(404);

  await openPublication(page, game.id);
  await expect(requiredLines(page).filter({ hasText: 'Missing' })).toHaveCount(0);
  await confirmStatusAction(page, 'Publish', `Publish '${title}'?`, 'Publish game');
  await expect(page.getByText('Game published')).toBeVisible();
  await expect(page.getByRole('link', { name: 'View on site (opens in a new tab)' })).toBeVisible();

  expect(await publicGameStatus(game.slug)).toBe(200);
  expect(await publicBuildId(game.slug)).toBe(live);

  // The website's lists: the game's category page and the search.
  await expectGameOnLists(await openWebsite(context), game, {
    categorySlug: category.slug,
    searchText: suffix,
    listed: true,
  });
});
