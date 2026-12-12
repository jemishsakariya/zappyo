/**
 * Scenario 9, "Admin uploads a new game version" (kyp/testing.md section 4; the admin side is P2-AD-20,
 * kyp/adminpanel/game-management-flow.md Steps 8 and 9). Everything is real: the admin panel's upload
 * sends the ZIP to storage, the worker scans and unpacks it, and the version history's Activate makes it
 * live. While the new version is uploaded and processed the live one keeps playing; once it is made live
 * the public game resource (what the website's game page reads) plays it, and the old one stays in the
 * history.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  activeBuildLine,
  buildIdOf,
  chooseActivate,
  createTestGame,
  deleteTestGames,
  markPublished,
  publicBuildId,
  uploadReadyVersion,
  versionEntry,
} from '../fixtures/game-builds';

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('a new version is processed while the live one keeps playing, then made live', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const title = `New Version Game ${randomBytes(3).toString('hex')}`;
  const game = await createTestGame(page, title, []);
  await page.goto(`/games/${game.id}/builds`);

  // Version 1, made live and published.
  await uploadReadyVersion(page, 'html5-minimal.zip', 1);
  await chooseActivate(page, 1);
  const first = page.getByRole('alertdialog', {
    name: `Make version 1 the live version of '${title}'?`,
  });
  await first.getByRole('button', { name: 'Make live' }).click();
  await expect(page.getByText('Version 1 is now live.')).toBeVisible();
  await expect(activeBuildLine(page)).toHaveText('Version 1');
  const v1 = await buildIdOf(page, 1);
  await markPublished(game.id);
  expect(await publicBuildId(game.slug)).toBe(v1);

  // Version 2 is uploaded and processed: the live version does not change.
  await uploadReadyVersion(page, 'html5-nested-root.zip', 2);
  await expect(activeBuildLine(page)).toHaveText('Version 1');
  await expect(versionEntry(page, 1).getByText('Active')).toBeVisible();
  await expect(versionEntry(page, 2).getByText('Active')).toHaveCount(0);
  expect(await publicBuildId(game.slug)).toBe(v1);

  // Made live: the Active tag moves, the public resource plays it, version 1 stays in the history.
  await chooseActivate(page, 2);
  await page
    .getByRole('alertdialog', { name: `Make version 2 the live version of '${title}'?` })
    .getByRole('button', { name: 'Make live' })
    .click();
  await expect(page.getByText('Version 2 is now live.')).toBeVisible();
  await expect(versionEntry(page, 2).getByText('Active')).toBeVisible();
  await expect(versionEntry(page, 1).getByText('Active')).toHaveCount(0);
  await expect(activeBuildLine(page)).toHaveText('Version 2');
  const v2 = await buildIdOf(page, 2);
  await expect.poll(() => publicBuildId(game.slug)).toBe(v2);
  await expect(versionEntry(page, 1).getByText('Ready')).toBeVisible();
});
