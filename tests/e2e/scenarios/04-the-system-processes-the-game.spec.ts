/**
 * Scenario 4, "The system processes the game successfully" (kyp/testing.md section 4; the pipeline is
 * kyp/backend/game-pipeline.md, the admin side P2-AD-16 and P2-AD-17). A build with one sample of every
 * file type the game host serves, pre-compressed ones included, is uploaded from the Builds tab. The
 * status panel follows it through every stage to Ready, its page shows what the worker found, and its files
 * are in storage under the build's own folder: as many as the build says it has.
 */
import { randomBytes } from 'node:crypto';

import { expect, test } from '@playwright/test';
import { requiredEnv } from '@admin-tests/test-env';
import { createStorage, parseStorageConfig, storageKeys, type Storage } from '@zappyo/storage';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import {
  buildDetail,
  buildIdOf,
  createTestGame,
  deleteTestGames,
  uploadReadyVersion,
  versionHistory,
} from '../fixtures/game-builds';

/** How many files storage holds under a prefix. */
async function countObjects(storage: Storage, prefix: string): Promise<number> {
  let count = 0;
  for await (const object of storage.listObjects('games', prefix)) {
    expect(object.key.startsWith(prefix)).toBe(true);
    count += 1;
  }
  return count;
}

let storage: Storage;

test.beforeAll(() => {
  requiredEnv('STORAGE_ENDPOINT');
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

test('an uploaded build goes through every stage to Ready, with its files in storage', async ({
  page,
}) => {
  test.setTimeout(360_000);
  const game = await createTestGame(page, `Processed Game ${randomBytes(3).toString('hex')}`, []);
  await page.goto(`/games/${game.id}/builds`);

  await uploadReadyVersion(page, 'game-header-samples.zip', 1);
  const panel = page.getByRole('region', { name: 'Version 1' });
  await expect(panel.getByText('This version is ready.')).toBeVisible();
  await expect(panel.getByRole('list', { name: 'Build steps' })).toHaveText(
    /Uploaded \(done\).*Queued \(done\).*Security scan \(done\).*Processing files \(done\).*Ready \(done\)/u,
  );
  await expect(versionHistory(page)).toBeVisible();
  const buildId = await buildIdOf(page, 1);

  await panel.getByRole('link', { name: 'View the build’s details' }).click();
  await expect(page).toHaveURL(`/games/${game.id}/builds/${buildId}`);
  await expect(buildDetail(page, 'About this build', 'Start file')).toHaveText('index.html');
  await expect(buildDetail(page, 'Safety checks', 'Malware scan')).toHaveText('Clean');
  await expect(buildDetail(page, 'Safety checks', 'Refused files')).toHaveText('None');
  await expect(
    page.getByRole('list', { name: 'Processing log' }).getByRole('listitem'),
  ).not.toHaveCount(0);

  const fileCount = Number(
    (await buildDetail(page, 'About this build', 'Files').textContent())?.replaceAll(',', ''),
  );
  expect(fileCount).toBeGreaterThan(5);
  expect(await countObjects(storage, storageKeys.buildPrefix(game.gameKey, buildId))).toBe(
    fileCount,
  );
});
