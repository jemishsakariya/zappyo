/**
 * P2-AD-14: the game editor's Game configuration tab in a real browser, against the real API. The game
 * setup (devices) and the player settings are saved and come back the same after a reload; saving the
 * player settings once takes the warning dot off the tab. An external game's address is checked at once
 * and the failed check is shown line by line. A save made from an older version opens the stale-update
 * dialog. Without `games.edit` the tab is read only. axe passes on each.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { z } from 'zod';

import { createTestAdmin, signInThroughApi } from './support/admin-accounts';
import { AxeBuilder } from './support/axe';
import { csrfToken } from './support/categories';
import { createTestGame, deleteTestGames, readTestGame } from './support/games';
import { waitForHydration } from './support/hydration';
import { ADMIN_TEST_ORIGIN } from './support/test-servers';

const RuntimeConfigSchema = z.object({ data: z.record(z.string(), z.unknown()) });

function suffix(): string {
  return randomBytes(3).toString('hex');
}

async function expectNoAxeViolations(page: Page): Promise<void> {
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

const setupForm = (page: Page) => page.getByRole('form', { name: 'Game setup' });
const playerForm = (page: Page) => page.getByRole('form', { name: 'Player settings' });
const addressForm = (page: Page) => page.getByRole('form', { name: 'Game address' });
const configurationTab = (page: Page, missing: boolean) =>
  page.getByRole('navigation', { name: 'Game sections' }).getByRole('link', {
    name: missing ? 'Game configuration (missing required information)' : 'Game configuration',
    exact: true,
  });

async function openConfiguration(page: Page, gameId: string): Promise<void> {
  await page.goto(`/games/${gameId}/configuration`);
  await expect(playerForm(page)).toBeVisible();
  await waitForHydration(playerForm(page));
}

async function readRuntimeConfig(page: Page, gameId: string): Promise<Record<string, unknown>> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}/runtime-config`);
  expect(response.status()).toBe(200);
  return RuntimeConfigSchema.parse(await response.json()).data;
}

test.afterEach(deleteTestGames);

test.describe('with games.edit', () => {
  test.beforeEach(async ({ context }) => {
    await signInThroughApi(context, await createTestAdmin());
  });

  test('the setup and the player settings are saved and kept after a reload', async ({ page }) => {
    test.slow();
    const game = await createTestGame(page, `Configured Game ${suffix()}`, []);
    await openConfiguration(page, game.id);
    // No player settings saved yet: the tab carries the warning dot.
    await expect(configurationTab(page, true)).toBeVisible();
    await expect(setupForm(page).getByRole('radio', { name: /ZIP upload/ })).toBeChecked();
    await expect(setupForm(page).getByText(/No version is active yet/)).toBeVisible();
    await expect(setupForm(page).getByRole('combobox', { name: 'Engine' })).toHaveCount(0);
    await expect(playerForm(page).getByText(/These are the defaults/)).toBeVisible();
    await expectNoAxeViolations(page);

    const devices = setupForm(page).getByRole('group', { name: 'Supported devices' });
    const phone = devices.getByRole('checkbox', { name: 'Phone' });
    const phoneWas = await phone.isChecked();
    await phone.click();
    await setupForm(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Game setup saved')).toBeVisible();

    const player = playerForm(page);
    await player.getByRole('combobox', { name: 'Orientation' }).selectOption('LANDSCAPE');
    await player.getByRole('textbox', { name: /Aspect ratio/ }).fill('4:3');
    await player.getByRole('checkbox', { name: 'Microphone' }).click();
    await player
      .getByRole('textbox', { name: 'Servers the game may contact' })
      .fill('api.example.com\nscores.example.com');
    await player.getByRole('textbox', { name: 'Start parameters' }).fill('level=2');
    await player.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Player settings saved')).toBeVisible();
    // The orientation is set now: the tab no longer misses anything it owns.
    await expect(configurationTab(page, false)).toBeVisible();

    const saved = await readRuntimeConfig(page, game.id);
    expect(saved).toMatchObject({
      orientation: 'LANDSCAPE',
      aspectRatio: '4:3',
      iframePermissions: ['MICROPHONE'],
      networkAllowlist: ['api.example.com', 'scores.example.com'],
      runtimeParameters: { level: '2' },
    });

    await page.reload();
    await expect(playerForm(page)).toBeVisible();
    await expect(setupForm(page).getByRole('checkbox', { name: 'Phone' })).toBeChecked({
      checked: !phoneWas,
    });
    await expect(player.getByRole('combobox', { name: 'Orientation' })).toHaveValue('LANDSCAPE');
    await expect(player.getByRole('textbox', { name: /Aspect ratio/ })).toHaveValue('4:3');
    await expect(player.getByRole('checkbox', { name: 'Microphone' })).toBeChecked();
    await expect(player.getByRole('textbox', { name: 'Start parameters' })).toHaveValue('level=2');
    await expect(player.getByText(/These are the defaults/)).toHaveCount(0);
  });

  test('a wrong value is shown on its field and nothing is saved', async ({ page }) => {
    const game = await createTestGame(page, `Wrong Settings ${suffix()}`, []);
    await openConfiguration(page, game.id);
    const player = playerForm(page);
    await player.getByRole('textbox', { name: /Aspect ratio/ }).fill('16/9');
    await player.getByRole('textbox', { name: 'Image servers' }).fill('https://img.example.com');
    await player.getByRole('button', { name: 'Save' }).click();
    await expect(player.getByText('Use width:height, for example 16:9.')).toBeVisible();
    await expect(
      player.getByText(
        'Line 1: use a host name such as cdn.example.com, without https:// or a path.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    expect((await readRuntimeConfig(page, game.id)).updatedAt).toBeNull();
  });

  test('an external game’s address is checked, and a failed check is shown line by line', async ({
    page,
  }) => {
    const game = await createTestGame(page, `Outside Check ${suffix()}`, []);
    const moved = await page.request.patch(`/api/v1/admin/games/${game.id}`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: { integrationMethod: 'EXTERNAL_URL', updatedAt: game.updatedAt },
    });
    expect(moved.status()).toBe(200);
    await openConfiguration(page, game.id);
    const address = addressForm(page);
    await expect(address.getByText('Not checked yet.')).toBeVisible();
    await expect(setupForm(page).getByRole('region', { name: 'Game files' })).toHaveCount(0);

    // The trusted domains list is empty in tests: the check stops at the domain, without a request.
    await address
      .getByRole('textbox', { name: /Game address/ })
      .fill('https://games.example.test/play');
    await address.getByRole('button', { name: 'Check URL' }).click();
    await expect(page.getByText('Address checked and saved')).toBeVisible();
    const checks = address.getByRole('list', { name: 'Address checks' });
    await expect(checks.getByRole('listitem')).toHaveText([
      /Uses HTTPS: passed/,
      /The domain is on the allowed list: failed/,
      /The page answers: not checked/,
      /The page allows being embedded: not checked/,
    ]);
    await expectNoAxeViolations(page);
    expect(await readTestGame(page, game.id)).toMatchObject({ integrationMethod: 'EXTERNAL_URL' });

    // The check moved the game's version; the setup form saves from the new one without a conflict.
    await setupForm(page)
      .getByRole('group', { name: 'Supported devices' })
      .getByRole('checkbox', { name: 'Tablet' })
      .click();
    await setupForm(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Game setup saved')).toBeVisible();

    await page.reload();
    await expect(addressForm(page).getByRole('textbox', { name: /Game address/ })).toHaveValue(
      'https://games.example.test/play',
    );
    await expect(
      addressForm(page).getByText(
        /Last check: Refused, .*games\.example\.test is not on the trusted/,
      ),
    ).toBeVisible();
  });

  test('player settings saved from an older version open the stale-update dialog', async ({
    page,
  }) => {
    const game = await createTestGame(page, `Stale Settings ${suffix()}`, []);
    await openConfiguration(page, game.id);
    await playerForm(page).getByRole('checkbox', { name: 'Camera' }).click();

    // Someone else saves the player settings meanwhile.
    const config = await readRuntimeConfig(page, game.id);
    const elsewhere = await page.request.put(`/api/v1/admin/games/${game.id}/runtime-config`, {
      headers: { origin: ADMIN_TEST_ORIGIN, 'x-csrf-token': await csrfToken(page) },
      data: { ...config, aspectRatio: '21:9' },
    });
    expect(elsewhere.status()).toBe(200);

    await playerForm(page).getByRole('button', { name: 'Save' }).click();
    const dialog = page.getByRole('alertdialog', {
      name: 'Someone else saved this while you were editing',
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Browser features:');
    await expectNoAxeViolations(page);

    await dialog.getByRole('button', { name: 'Load the latest version' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(playerForm(page).getByRole('textbox', { name: /Aspect ratio/ })).toHaveValue(
      '21:9',
    );
    await playerForm(page).getByRole('checkbox', { name: 'Camera' }).click();
    await playerForm(page).getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Player settings saved')).toBeVisible();
    expect(await readRuntimeConfig(page, game.id)).toMatchObject({
      aspectRatio: '21:9',
      iframePermissions: ['CAMERA'],
    });
  });
});

test('without games.edit the Game configuration tab is read only', async ({ page, context }) => {
  await signInThroughApi(context, await createTestAdmin());
  const game = await createTestGame(page, `Viewed Configuration ${suffix()}`, []);
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin({ roles: ['analytics-viewer'] }));

  await openConfiguration(page, game.id);
  await expect(setupForm(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await expect(playerForm(page).getByRole('checkbox', { name: 'Camera' })).toBeDisabled();
  await expectNoAxeViolations(page);

  // The super admin cleans up after the test.
  await context.clearCookies();
  await signInThroughApi(context, await createTestAdmin());
});
