/**
 * Scenario 13, "Admin integrates a Phaser game" (kyp/testing.md section 4), the admin half: our Phaser
 * example with the Zappyo SDK (P2-FE-12, `example-phaser-sdk.zip`) is uploaded, found to be Phaser, given
 * the SDK's loading events, made live and played in the private preview through the real game host
 * (`fixtures/integrations.ts`). The website half is P2-FE-15.
 */
import { test } from '@playwright/test';

import { createTestAdmin, signInThroughApi } from '../fixtures/admin-accounts';
import { deleteTestGames } from '../fixtures/game-builds';
import { startGameHost, type ProxyContainer } from '../fixtures/game-host';
import { integrateEngineGame } from '../fixtures/integrations';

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

test('the Phaser example is processed as Phaser, made live and played in the preview', async ({
  page,
}) => {
  test.setTimeout(360_000);
  await integrateEngineGame(page, proxy, {
    fixture: 'example-phaser-sdk.zip',
    engine: 'Phaser',
    usesSdk: true,
  });
});
