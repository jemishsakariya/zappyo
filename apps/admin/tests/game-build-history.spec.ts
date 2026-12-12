/**
 * P2-AD-18: the version history on the Builds tab in a real browser, against the real API, storage and
 * worker. Two builds uploaded one after the other appear in the history newest first without a reload,
 * each reaching Ready, and the status panel follows the newest. axe passes on the tab.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { fixtureBytes, type FixtureName } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { createTestGame, deleteTestGames } from './support/games';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from './support/hydration';

/** The worker scans and unpacks the build; on a busy machine that takes a while. */
const PROCESSED_TIMEOUT_MS = 90_000;

const upload = (page: Page) => page.getByRole('group', { name: 'Upload a build' });
const history = (page: Page) => page.getByRole('region', { name: 'Version history' });

/**
 * Chooses a test build in the upload on the open Builds tab and waits for it to be uploaded. The first
 * build goes through the file chooser. The second is set on the ZIP input itself: in Playwright's Firefox
 * the button's click reaches the input but no second file chooser opens on this page (a plain page opens
 * one every time), so a second pick is checked by hand in P2-AD-24.
 */
async function uploadFixture(
  page: Page,
  name: FixtureName,
  how: 'chooser' | 'input',
): Promise<void> {
  const button = upload(page).getByRole('button', { name: 'Choose ZIP file' });
  await waitForHydration(button);
  await expect(button).toBeEnabled();
  const file = { name, mimeType: 'application/zip', buffer: fixtureBytes(name) };
  if (how === 'chooser') {
    const chooser = await clickUntil(button, () =>
      page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
    );
    await chooser.setFiles(file);
  } else {
    await page.getByTestId('build-zip-input').setInputFiles(file);
  }
  await expect(upload(page).getByRole('status')).toHaveText(
    `“${name}” is uploaded. The new build is being checked now.`,
  );
}

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

test('new uploads appear in the version history, newest first, without a reload', async ({
  page,
}) => {
  test.slow();
  const game = await createTestGame(page, `History Game ${suffix()}`, []);
  await page.goto(`/games/${game.id}/builds`);
  await expect(history(page).getByText('No versions yet')).toBeVisible();

  await uploadFixture(page, 'html5-minimal.zip', 'chooser');
  const first = history(page).getByRole('row').filter({ hasText: 'Version 1' });
  await expect(first).toBeVisible();
  await expect(first.getByText('Ready')).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });

  await uploadFixture(page, 'html5-nested-root.zip', 'input');
  const second = history(page).getByRole('row').filter({ hasText: 'Version 2' });
  await expect(second.getByText('Ready')).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });
  await expect(page.getByRole('region', { name: 'Version 2' })).toBeVisible();
  const versions = history(page).getByRole('link', { name: /^Version \d+$/ });
  await expect(versions).toHaveText(['Version 2', 'Version 1']);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await versions.first().click();
  await expect(page).toHaveURL(new RegExp(`/games/${game.id}/builds/[^/]+$`));
});

function suffix(): string {
  return randomBytes(3).toString('hex');
}
