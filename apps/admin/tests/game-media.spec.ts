/**
 * P2-AD-13: the game editor's Media tab in a real browser, against the real API and worker. Images are
 * chosen from the media library, screenshots are added and reordered, and all of it comes back the same
 * after a reload. Setting the icon and thumbnail takes the warning dot off the tab; removing the icon puts
 * it back. A save made from an older version opens the stale-update dialog. Without `games.edit` the tab
 * is read only. axe passes on each.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { createTestGame, deleteTestGames, readTestGame } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';
import { openLibrary, uniqueName, uploadInLibrary } from './support/media-library';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

const form = (page: Page) => page.getByRole('form', { name: 'Media' });
const saveButton = (page: Page) => form(page).getByRole('button', { name: 'Save' });
const screenshotRows = (page: Page) =>
  form(page).getByRole('list', { name: 'Screenshots' }).getByRole('listitem');
const mediaTab = (page: Page, missing: boolean) =>
  page.getByRole('navigation', { name: 'Game sections' }).getByRole('link', {
    name: missing ? 'Media (missing required information)' : 'Media',
    exact: true,
  });

async function openMedia(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/media`);
  await expect(form(page)).toBeVisible();
  await waitForHydration(form(page));
}

/** Opens the picker with `opener`, finds the file by name and uses it. */
async function chooseFile(page: Page, opener: string, dialogName: string, fileName: string) {
  await form(page).getByRole('button', { name: opener }).click();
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

/** The address of each screenshot's picture, in the order shown. */
async function screenshotSources(page: Page): Promise<Array<string | null>> {
  const rows = await screenshotRows(page).all();
  return Promise.all(rows.map((row) => row.locator('img').getAttribute('src')));
}

test.afterEach(deleteTestGames);

test.describe('with games.edit', () => {
  test.beforeEach(async ({ context }) => {
    await signInThroughApi(context, await createTestAdmin());
  });

  test('images are chosen, screenshots reordered, and all of it is kept after a reload', async ({
    page,
  }) => {
    test.slow();
    const first = uniqueName('game-shot-a');
    const second = uniqueName('game-shot-b');
    await openLibrary(page);
    const firstId = await uploadInLibrary(page, first);
    // A fresh library for the next file: after the first file's details panel closes, Firefox now and
    // then opens no file chooser at all.
    await openLibrary(page);
    const secondId = await uploadInLibrary(page, second);
    const game = await createTestGame(page, `Media Game ${suffix()}`, []);

    await openMedia(page, game.id);
    // A new game has no icon or thumbnail yet: the tab carries the warning dot.
    await expect(mediaTab(page, true)).toBeVisible();
    await expect(form(page).getByText('No screenshots yet.')).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    await expectNoAxeViolations(page);

    await chooseFile(page, 'Choose Icon', 'Choose icon', first);
    await chooseFile(page, 'Choose Thumbnail', 'Choose thumbnail', second);
    // The test images are 96 pixels wide: the tab warns, and still saves them.
    await expect(
      form(page)
        .getByRole('group', { name: 'Icon' })
        .getByText(/smaller than advised/),
    ).toBeVisible();
    await chooseFile(page, 'Add screenshot', 'Add screenshot', first);
    await chooseFile(page, 'Add screenshot', 'Add screenshot', second);
    await expect(screenshotRows(page)).toHaveCount(2);
    const before = await screenshotSources(page);
    await form(page).getByRole('button', { name: 'Move Screenshot 1 down' }).click();
    expect(await screenshotSources(page)).toEqual([before[1], before[0]]);
    await expect(form(page).getByText('2 of 20')).toBeVisible();
    await expectNoAxeViolations(page);

    await saveButton(page).click();
    await expect(page.getByText('Images saved')).toBeVisible();
    await expect(saveButton(page)).toBeDisabled();
    // The icon and thumbnail are set: the Media tab no longer misses anything.
    await expect(mediaTab(page, false)).toBeVisible();

    const saved = await readTestGame(page, game.id);
    expect(saved.media.map((item) => [item.role, item.asset.id])).toEqual(
      expect.arrayContaining([
        ['ICON', firstId],
        ['THUMBNAIL', secondId],
      ]),
    );
    expect(
      saved.media
        .filter((item) => item.role === 'SCREENSHOT')
        .toSorted((a, b) => a.sortOrder - b.sortOrder)
        .map((item) => item.asset.id),
    ).toEqual([secondId, firstId]);

    await page.reload();
    await expect(form(page)).toBeVisible();
    await expect(form(page).getByRole('button', { name: 'Change Icon' })).toBeVisible();
    await expect(form(page).getByRole('button', { name: 'Change Thumbnail' })).toBeVisible();
    await expect(screenshotRows(page)).toHaveCount(2);
    expect(await screenshotSources(page)).toEqual([before[1], before[0]]);

    // Removing the icon brings the warning dot back.
    await waitForHydration(form(page));
    await form(page).getByRole('button', { name: 'Remove Icon' }).click();
    await saveButton(page).click();
    await expect(page.getByText('Images saved')).toBeVisible();
    await expect(mediaTab(page, true)).toBeVisible();
    expect((await readTestGame(page, game.id)).media.some((item) => item.role === 'ICON')).toBe(
      false,
    );
  });

  test('a save made from an older version opens the stale-update dialog', async ({ page }) => {
    test.slow();
    const name = uniqueName('stale-icon');
    await openLibrary(page);
    await uploadInLibrary(page, name);
    const game = await createTestGame(page, `Stale Media ${suffix()}`, []);
    await openMedia(page, game.id);
    await chooseFile(page, 'Choose Icon', 'Choose icon', name);

    // Someone else saves the game meanwhile: the images are part of the same game version.
    const elsewhere = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: { publisher: 'Someone Else', updatedAt: game.updatedAt },
    });
    expect(elsewhere.status()).toBe(200);

    await saveButton(page).click();
    const dialog = page.getByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Icon:');
    await expectNoAxeViolations(page);
    expect((await readTestGame(page, game.id)).media).toEqual([]);

    await dialog.getByRole('button', { name: 'Load the latest version' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(form(page).getByRole('button', { name: 'Choose Icon' })).toBeVisible();
    await chooseFile(page, 'Choose Icon', 'Choose icon', name);
    await saveButton(page).click();
    await expect(page.getByText('Images saved')).toBeVisible();
    expect((await readTestGame(page, game.id)).media.map((item) => item.role)).toEqual(['ICON']);
  });
});

test('without games.edit the Media tab is read only', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  const game = await createTestGame(page, `Viewed Media ${suffix()}`, []);
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));

  await openMedia(page, game.id);
  await expect(form(page).getByRole('group', { name: 'Icon' })).toContainText('No image chosen.');
  await expect(form(page).getByRole('button')).toHaveCount(0);
  await expectNoAxeViolations(page);

  // The super admin cleans up after the test.
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin());
});
