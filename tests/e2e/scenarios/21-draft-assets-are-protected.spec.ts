/**
 * Scenario 21, "Unauthorised access to draft assets is prevented" (kyp/testing.md section 4; BE-0007,
 * kyp/backend/game-pipeline.md section 11). Scenario 5 covers the preview's token; this one follows a real
 * upload. A build uploaded, processed and made live on a game that is still a draft is not served on the
 * game's public host, not without a token on the preview host, not straight from storage, and the public
 * game resource does not know the game. Once the game is published its live build is served, and a newer
 * version that is not live still is not.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';
import { requiredEnv } from '@admin-tests/test-env';
import { storageKeys } from '@zappyo/storage';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  buildIdOf,
  createTestGame,
  deleteTestGames,
  makeLive,
  markPublished,
  uploadReadyVersion,
} from '../fixtures/game-builds';
import {
  askProxy,
  publishedFileUrl,
  startGameHost,
  type ProxyContainer,
} from '../fixtures/game-host';
import { publicGameStatus } from '../fixtures/publication';

let proxy: ProxyContainer;

test.beforeAll(async () => {
  proxy = await startGameHost();
});

test.afterAll(() => {
  proxy.stop();
});

test.afterEach(deleteTestGames);

test.beforeEach(async ({ context }) => {
  await signInThroughApi(context, await createTestAdmin());
});

/** The HTTP status the game host answers for a URL. */
async function hostStatus(url: URL): Promise<number> {
  return (await askProxy(proxy, url)).status;
}

test("a draft game's build is served nowhere until the game is published", async ({ page }) => {
  test.setTimeout(360_000);
  const title = `Draft Files Game ${randomBytes(3).toString('hex')}`;
  const game = await createTestGame(page, title, []);
  await page.goto(`/games/${game.id}/builds`);
  await uploadReadyVersion(page, 'html5-minimal.zip', 1);
  await makeLive(page, title, 1);
  const v1 = await buildIdOf(page, 1);

  // A draft: the public host, the preview host without a token, storage and the public resource refuse.
  const published = publishedFileUrl(game.gameKey, v1, 'index.html');
  expect(await hostStatus(published)).toBe(404);
  const previewWithoutToken = new URL(
    `http://preview-${game.gameKey}.games.localhost:8080/${v1}/index.html`,
  );
  expect(await hostStatus(previewWithoutToken)).toBe(403);
  const storageUrl = `${requiredEnv('STORAGE_ENDPOINT')}/${requiredEnv('STORAGE_BUCKET_GAMES')}/${storageKeys.buildFile(game.gameKey, v1, 'index.html')}`;
  const fromStorage = await fetch(storageUrl);
  expect(fromStorage.status).toBe(403);
  expect(await publicGameStatus(game.slug)).toBe(404);

  // Version 2 is uploaded but not made live.
  await uploadReadyVersion(page, 'html5-nested-root.zip', 2);
  const v2 = await buildIdOf(page, 2);

  // Published: the live build is served (the host caches its answer for a few seconds), version 2 is not.
  await markPublished(game.id);
  await expect.poll(() => hostStatus(published), { timeout: 30_000 }).toBe(200);
  expect(await hostStatus(publishedFileUrl(game.gameKey, v2, 'index.html'))).toBe(404);
  expect(await publicGameStatus(game.slug)).toBe(200);
});
