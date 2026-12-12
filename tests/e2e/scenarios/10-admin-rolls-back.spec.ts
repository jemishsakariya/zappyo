/**
 * Scenario 10, "Admin rolls back to an older version" (kyp/testing.md section 4; the admin side is
 * P2-AD-20, kyp/adminpanel/game-management-flow.md Steps 10 and 11). Rolling back is Activate on an older
 * version, worded as a rollback: the Active tag moves back, the public game resource plays the older build
 * again and the newer one stays in the history. Its files can then be deleted; the version stays, marked
 * "Files deleted", and can no longer be made live.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { AxeBuilder } from '@admin-tests/axe';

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
  versionHistory,
} from '../fixtures/game-builds';

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('an older version is made live again, and the newer one stays in the history', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const title = `Rollback Game ${randomBytes(3).toString('hex')}`;
  const game = await createTestGame(page, title, []);
  await page.goto(`/games/${game.id}/builds`);
  await uploadReadyVersion(page, 'html5-minimal.zip', 1);
  await uploadReadyVersion(page, 'html5-nested-root.zip', 2);
  await chooseActivate(page, 2);
  await page.getByRole('alertdialog').getByRole('button', { name: 'Make live' }).click();
  await expect(activeBuildLine(page)).toHaveText('Version 2');
  await markPublished(game.id);
  const v1 = await buildIdOf(page, 1);
  const v2 = await buildIdOf(page, 2);
  expect(await publicBuildId(game.slug)).toBe(v2);

  await chooseActivate(page, 1);
  const dialog = page.getByRole('alertdialog', { name: `Roll back '${title}' to version 1?` });
  await expect(dialog).toContainText('The newer versions stay in the history.');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await dialog.getByRole('button', { name: 'Roll back' }).click();

  await expect(page.getByText('Version 1 is now live.')).toBeVisible();
  await expect(versionEntry(page, 1).getByText('Active')).toBeVisible();
  await expect(activeBuildLine(page)).toHaveText('Version 1');
  await expect.poll(() => publicBuildId(game.slug)).toBe(v1);
  await expect(versionEntry(page, 2).getByText('Ready')).toBeVisible();

  // The newer version's files are deleted; the version stays, and cannot be made live any more.
  await versionHistory(page).getByRole('button', { name: 'Actions for Version 2' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page
    .getByRole('alertdialog', { name: 'Delete the files of version 2?' })
    .getByRole('button', { name: 'Delete files' })
    .click();
  await expect(page.getByText('The files of version 2 are deleted.')).toBeVisible();
  await expect(versionEntry(page, 2).getByText('Files deleted')).toBeVisible();
  await versionHistory(page).getByRole('button', { name: 'Actions for Version 2' }).click();
  await expect(page.getByRole('menuitem', { name: 'Open' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Activate' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  // The live version has no Delete.
  await versionHistory(page).getByRole('button', { name: 'Actions for Version 1' }).click();
  await expect(page.getByRole('menuitem', { name: 'Delete' })).toHaveCount(0);
  expect(await publicBuildId(game.slug)).toBe(v1);
});
