/**
 * Scenario 22, "Malicious archive extraction is prevented" (kyp/testing.md section 4; the checks are
 * kyp/backend/game-pipeline.md sections 4 to 6, the admin side P2-AD-17). Archives that try to write
 * outside the build folder (by a path or a symbolic link), expand far beyond their size, carry a server script or hold a file the virus
 * scanner knows are uploaded from the Builds tab like any other build. Each is rejected with a clear
 * message and no Retry, its API status is `REJECTED` with the reason, and nothing of it reaches the games
 * bucket.
 */
import { randomBytes } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';
import { CLICK_EFFECT_TIMEOUT_MS, clickUntil, waitForHydration } from '@admin-tests/hydration';
import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';
import { fixtureBytes, type FixtureName } from '@zappyo/test-fixtures';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { createTestGame, deleteTestGames, PROCESSED_TIMEOUT_MS } from '../fixtures/game-builds';

/** The status and error code of the game's only build, as the admin API lists it. */
async function onlyBuild(
  page: Page,
  gameId: string,
): Promise<{ status: unknown; errorCode: unknown }> {
  const response = await page.request.get(`/api/v1/admin/games/${gameId}/builds`);
  expect(response.status()).toBe(200);
  const body: unknown = await response.json();
  const list: unknown =
    typeof body === 'object' && body !== null ? Reflect.get(body, 'data') : null;
  expect(Array.isArray(list) && list.length === 1).toBe(true);
  const build: unknown = Array.isArray(list) ? list[0] : null;
  if (typeof build !== 'object' || build === null) {
    throw new Error('The game has no build.');
  }
  return { status: Reflect.get(build, 'status'), errorCode: Reflect.get(build, 'errorCode') };
}

const CASES: ReadonlyArray<{ fixture: FixtureName; code: string; message: string }> = [
  {
    fixture: 'evil-path-traversal.zip',
    code: 'UNSAFE_PATH',
    message: 'The archive contains unsafe content.',
  },
  {
    fixture: 'evil-symlink.zip',
    code: 'UNSAFE_PATH',
    message: 'The archive contains unsafe content.',
  },
  {
    fixture: 'evil-zip-bomb.zip',
    code: 'ZIP_BOMB_SUSPECTED',
    message: 'The archive contains unsafe content.',
  },
  {
    fixture: 'evil-php-inside.zip',
    code: 'UNSAFE_FILE_TYPE',
    message: 'The archive contains unsafe content.',
  },
  {
    fixture: 'evil-eicar.zip',
    code: 'MALWARE_DETECTED',
    message: 'The security scan flagged a file.',
  },
];

let storage: Storage;

test.beforeAll(() => {
  // eslint-disable-next-line no-restricted-properties -- the STORAGE_* values of the .env the config loaded
  storage = createStorage(parseStorageConfig(process.env));
});

test.afterAll(() => {
  storage.close();
});

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

for (const { fixture, code, message } of CASES) {
  test(`${fixture} is rejected and nothing of it is stored`, async ({ page }) => {
    test.setTimeout(240_000);
    const game = await createTestGame(page, `Rejected ${randomBytes(3).toString('hex')}`, []);
    await page.goto(`/games/${game.id}/builds`);
    const upload = page.getByRole('group', { name: 'Upload a build' });
    const button = upload.getByRole('button', { name: 'Choose ZIP file' });
    await waitForHydration(button);
    const chooser = await clickUntil(button, () =>
      page.waitForEvent('filechooser', { timeout: CLICK_EFFECT_TIMEOUT_MS }),
    );
    await chooser.setFiles({
      name: fixture,
      mimeType: 'application/zip',
      buffer: fixtureBytes(fixture),
    });

    const panel = page.getByRole('region', { name: 'Version 1' });
    await expect(
      panel.getByText('This build failed a security check and cannot be used.'),
    ).toBeVisible({ timeout: PROCESSED_TIMEOUT_MS });
    await expect(panel.getByText(message)).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Retry', exact: true })).toHaveCount(0);

    expect(await onlyBuild(page, game.id)).toEqual({ status: 'REJECTED', errorCode: code });

    const stored: string[] = [];
    for await (const object of storage.listObjects('games', storageKeys.gamePrefix(game.gameKey))) {
      stored.push(object.key);
    }
    expect(stored).toEqual([]);
  });
}
