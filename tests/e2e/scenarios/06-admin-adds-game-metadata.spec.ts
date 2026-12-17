/**
 * Scenario 6, "Admin adds game metadata" (kyp/testing.md section 4; the admin side is P2-AD-12, P2-AD-13
 * and P2-AD-14, kyp/adminpanel/game-management-flow.md Steps 2 and 3). A new game misses almost every
 * publish requirement. The admin fills them in the editor's own tabs (Basic, Media, Game configuration),
 * and afterwards the API's publish check and the Publication tab's checklist miss only the build.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from '@admin-tests/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from '@admin-tests/media-library';
import { typeInEditor } from '@admin-tests/rich-text-typing';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { createTestGame, deleteTestGames } from '../fixtures/game-builds';
import {
  createTestCategory,
  deleteTestCategories,
  missingForPublish,
  openPublication,
  requiredLines,
} from '../fixtures/publication';

/** Opens one of the editor's tabs and waits until its form can be used. */
async function openTab(page: Page, gameId: string, tab: string, formName: string): Promise<void> {
  await page.goto(`/games/${gameId}/${tab}`);
  await expect(page.getByRole('form', { name: formName })).toBeVisible();
  await waitForHydration(page.getByRole('main'));
}

/** Chooses an image from the media library in the Media tab's picker. */
async function chooseImage(page: Page, opener: string, dialogName: string, fileName: string) {
  await page.getByRole('form', { name: 'Media' }).getByRole('button', { name: opener }).click();
  const picker = page.getByRole('dialog', { name: dialogName });
  await picker.getByLabel('Search media').fill(fileName);
  // Firefox now and then drops one of these clicks: click again until each has its effect.
  const card = picker.getByRole('button', { name: `Choose ${fileName}` });
  await clickUntil(card, () =>
    expect(card).toHaveAttribute('aria-pressed', 'true', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
  await clickUntil(picker.getByRole('button', { name: 'Use this file' }), () =>
    expect(picker).toBeHidden({ timeout: CLICK_EFFECT_TIMEOUT_MS }),
  );
}

// Games first: a category that still has games cannot be deleted.
test.afterEach(deleteTestGames);
test.afterEach(deleteTestCategories);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('the details filled in the editor tabs leave only the build missing for publishing', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const suffix = randomBytes(3).toString('hex');
  const imageName = uniqueName('scenario-six');
  await openLibrary(page);
  await uploadInLibrary(page, imageName);
  await createTestCategory(page, { name: `Scenario Six ${suffix}` });
  const game = await createTestGame(page, `Metadata Game ${suffix}`, []);
  expect(await missingForPublish(page, game.id)).toEqual(
    expect.arrayContaining([
      'shortDescription',
      'longDescription',
      'primaryCategory',
      'activeBuild',
    ]),
  );

  // Basic: the descriptions, the category and the licence.
  await openTab(page, game.id, 'basic', 'Basic');
  const basic = page.getByRole('form', { name: 'Basic' });
  await basic.getByLabel('Short description').fill('Jump across the rooftops before sunrise.');
  await basic.getByRole('textbox', { name: 'Long description' }).click();
  await typeInEditor(page, 'Three cities, one night, no second chances.');
  await basic.getByLabel('Add a category').selectOption({ label: `Scenario Six ${suffix}` });
  await basic.getByRole('button', { name: 'Add category' }).click();
  await basic
    .getByRole('group', { name: 'Primary category' })
    .getByRole('radio', { name: `Scenario Six ${suffix}` })
    .check();
  await basic.getByLabel('Licensing information').fill('Made for the end-to-end tests.');
  await basic.getByLabel('We have the right to distribute this game').check();
  await basic.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Game saved')).toBeVisible();

  // Media: the icon and the thumbnail.
  await openTab(page, game.id, 'media', 'Media');
  await chooseImage(page, 'Choose Icon', 'Choose icon', imageName);
  await chooseImage(page, 'Choose Thumbnail', 'Choose thumbnail', imageName);
  await page
    .getByRole('form', { name: 'Media' })
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(page.getByText('Images saved')).toBeVisible();

  // Game configuration: the devices, and the player settings saved once.
  await openTab(page, game.id, 'configuration', 'Game setup');
  const setup = page.getByRole('form', { name: 'Game setup' });
  const devices = setup.getByRole('group', { name: 'Supported devices' });
  await devices.getByRole('checkbox', { name: 'Desktop' }).check();
  await devices.getByRole('checkbox', { name: 'Phone' }).check();
  await setup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Game setup saved')).toBeVisible();
  const player = page.getByRole('form', { name: 'Player settings' });
  await player.getByRole('combobox', { name: 'Orientation' }).selectOption('LANDSCAPE');
  await player.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Player settings saved')).toBeVisible();

  expect(await missingForPublish(page, game.id)).toEqual(['activeBuild']);
  await openPublication(page, game.id);
  const missing = requiredLines(page).filter({ hasText: 'Missing' });
  await expect(missing).toHaveCount(1);
  await expect(missing).toContainText('A ready active build');
});
